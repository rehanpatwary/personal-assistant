import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client, type ConnectConfig } from 'ssh2';
import type { HostSecretInput, HostTarget } from './types.ts';

function expandHome(filePath: string): string {
  if (filePath.startsWith('~/')) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

async function buildConnectConfig(
  host: HostTarget,
  secret?: HostSecretInput
): Promise<ConnectConfig> {
  const config: ConnectConfig = {
    host: host.hostname,
    port: host.port,
    username: host.username,
    readyTimeout: 12000,
    keepaliveInterval: 10000,
  };

  if (host.authMethod === 'ephemeral-password') {
    if (!secret?.password) {
      throw new Error(
        'No session password stored for this SSH host. Re-enter credentials in the SSH target settings.'
      );
    }
    config.password = secret.password;
    return config;
  }

  if (host.authMethod === 'ephemeral-key') {
    if (!secret?.privateKey) {
      throw new Error(
        'No session private key stored for this SSH host. Paste your key in the SSH target settings.'
      );
    }
    config.privateKey = secret.privateKey;
    if (secret.passphrase) {
      config.passphrase = secret.passphrase;
    }
    return config;
  }

  if (host.authMethod === 'ssh-agent') {
    const sock = process.env.SSH_AUTH_SOCK;
    if (!sock) {
      throw new Error(
        'SSH_AUTH_SOCK is not set on this server. Use a Key File or Session Private Key instead.'
      );
    }
    config.agent = sock;
    return config;
  }

  // key-file
  const resolvedPath = expandHome(
    host.keyPath?.trim() ||
      process.env.JARVIS_SSH_DEFAULT_KEY_PATH?.trim() ||
      '~/.ssh/id_ed25519'
  );
  try {
    config.privateKey = await fs.readFile(resolvedPath, 'utf8');
  } catch {
    throw new Error(
      `Could not read SSH key file at "${resolvedPath}". Check the path or provide an ephemeral private key.`
    );
  }
  if (secret?.passphrase) {
    config.passphrase = secret.passphrase;
  }
  return config;
}

export interface SshTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  remoteInfo?: string;
}

export async function testSshConnection(
  host: HostTarget,
  secret?: HostSecretInput
): Promise<SshTestResult> {
  const startedAt = Date.now();
  let config: ConnectConfig;
  try {
    config = await buildConnectConfig(host, secret);
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: err instanceof Error ? err.message : 'Invalid SSH authentication settings.',
    };
  }

  return new Promise((resolve) => {
    const conn = new Client();
    let settled = false;

    const finish = (result: SshTestResult) => {
      if (settled) return;
      settled = true;
      try {
        conn.end();
      } catch {
        // ignore close errors
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: `Connection to ${host.hostname}:${host.port} timed out after 12s.`,
      });
    }, 12500);

    conn.on('ready', () => {
      conn.exec('uname -srm && pwd', (err, stream) => {
        if (err) {
          clearTimeout(timer);
          finish({
            ok: false,
            latencyMs: Date.now() - startedAt,
            message: `SSH authenticated, but probe command failed: ${err.message}`,
          });
          return;
        }
        let output = '';
        stream.on('data', (chunk: Buffer) => {
          output += chunk.toString('utf8');
        });
        stream.stderr.on('data', (chunk: Buffer) => {
          output += chunk.toString('utf8');
        });
        stream.on('close', (code: number) => {
          clearTimeout(timer);
          const clean = output.trim().replace(/\s+/g, ' · ');
          finish({
            ok: code === 0,
            latencyMs: Date.now() - startedAt,
            message:
              code === 0
                ? `Connected (${Date.now() - startedAt}ms) — ${clean || 'shell ready'}`
                : `SSH probe exited with status ${code}`,
            remoteInfo: clean,
          });
        });
      });
    });

    conn.on('error', (err) => {
      clearTimeout(timer);
      finish({
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: `SSH connection error: ${err.message}`,
      });
    });

    try {
      conn.connect(config);
    } catch (err) {
      clearTimeout(timer);
      finish({
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: err instanceof Error ? err.message : 'Failed to initiate SSH connection.',
      });
    }
  });
}

export async function runSshCommand(params: {
  host: HostTarget;
  secret?: HostSecretInput;
  command: string;
  onLine: (stream: 'stdout' | 'stderr' | 'system', line: string) => void;
  signal?: AbortSignal;
}): Promise<{ exitCode: number }> {
  const config = await buildConnectConfig(params.host, params.secret);

  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;

    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      try {
        conn.end();
      } catch {
        // ignore
      }
      fn();
    };

    const onAbort = () => {
      params.onLine('system', 'Cancellation signal sent — closing SSH channel.');
      done(() => resolve({ exitCode: 130 }));
    };

    if (params.signal) {
      if (params.signal.aborted) {
        onAbort();
        return;
      }
      params.signal.addEventListener('abort', onAbort, { once: true });
    }

    conn.on('ready', () => {
      params.onLine(
        'system',
        `SSH session established with ${params.host.username}@${params.host.hostname}:${params.host.port}`
      );
      conn.exec(params.command, (err, stream) => {
        if (err) {
          done(() => reject(err));
          return;
        }

        let stdoutBuf = '';
        let stderrBuf = '';

        stream.on('data', (chunk: Buffer) => {
          stdoutBuf += chunk.toString('utf8');
          const lines = stdoutBuf.split(/\r?\n/);
          stdoutBuf = lines.pop() ?? '';
          for (const line of lines) {
            if (line.length > 0) params.onLine('stdout', line);
          }
        });

        stream.stderr.on('data', (chunk: Buffer) => {
          stderrBuf += chunk.toString('utf8');
          const lines = stderrBuf.split(/\r?\n/);
          stderrBuf = lines.pop() ?? '';
          for (const line of lines) {
            if (line.length > 0) params.onLine('stderr', line);
          }
        });

        stream.on('close', (code: number | null) => {
          if (stdoutBuf.trim()) params.onLine('stdout', stdoutBuf.trim());
          if (stderrBuf.trim()) params.onLine('stderr', stderrBuf.trim());
          if (params.signal) {
            params.signal.removeEventListener('abort', onAbort);
          }
          done(() => resolve({ exitCode: code ?? 0 }));
        });
      });
    });

    conn.on('error', (err) => {
      if (params.signal) {
        params.signal.removeEventListener('abort', onAbort);
      }
      done(() => reject(err));
    });

    conn.connect(config);
  });
}
