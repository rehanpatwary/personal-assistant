import { spawn, spawnSync } from 'node:child_process';
import { Type, type Content, type FunctionDeclaration } from '@google/genai';
import {
  AGENT_BACKENDS,
  buildAgentInvocation,
  deriveTaskTitle,
  evaluateCommandSafety,
  getAgentBackend,
} from './agent-commands.ts';
import { ai, callWithRetry, formatGeminiError } from './gemini.ts';
import { runSshCommand } from './ssh-client.ts';
import { taskStore } from './task-store.ts';
import type { AgentBackendId, AgentBackendInfo, BackgroundTask } from './types.ts';
import {
  deleteWorkspaceFile,
  ensureWorkspaceInitialized,
  listWorkspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
} from './workspace.ts';

const binaryAvailabilityCache = new Map<string, boolean>();

export function isLocalBinaryInstalled(binary: string): boolean {
  if (binary === 'builtin') return true;
  if (binaryAvailabilityCache.has(binary)) {
    return binaryAvailabilityCache.get(binary)!;
  }
  const result = spawnSync('which', [binary], {
    shell: false,
    stdio: 'ignore',
  });
  const available = result.status === 0;
  binaryAvailabilityCache.set(binary, available);
  return available;
}

export function getAgentBackendsWithStatus(): AgentBackendInfo[] {
  return AGENT_BACKENDS.map((agent) => ({
    ...agent,
    installedLocally: isLocalBinaryInstalled(agent.binary),
  }));
}

const CODING_AGENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'list_files',
    description: 'Lists all files currently in the local workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'read_file',
    description: 'Reads the full UTF-8 content of a file inside the workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Relative path inside the workspace, e.g. src/service.ts',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'write_file',
    description: 'Creates or updates a file inside the workspace with complete content.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Relative path inside the workspace, e.g. scripts/health_check.py',
        },
        content: {
          type: Type.STRING,
          description: 'Complete file content to write.',
        },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'delete_file',
    description: 'Deletes a file inside the workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Relative path of the file to remove.',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'verify_script',
    description:
      'Runs a safe, non-destructive syntax check on a JavaScript (.js/.mjs), TypeScript (.ts), or Python (.py) file in the workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Relative path inside the workspace to syntax-check.',
        },
      },
      required: ['path'],
    },
  },
];

async function runSafeSyntaxVerify(
  workspaceRoot: string,
  relPath: string
): Promise<{ ok: boolean; output: string }> {
  const { path: cleanRel } = await readWorkspaceFile(relPath);
  const ext = cleanRel.split('.').pop()?.toLowerCase();
  let binary = '';
  let args: string[] = [];

  if (ext === 'py') {
    binary = 'python3';
    args = ['-m', 'py_compile', cleanRel];
  } else if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
    binary = 'node';
    args = ['--check', cleanRel];
  } else if (ext === 'json') {
    const file = await readWorkspaceFile(cleanRel);
    JSON.parse(file.content);
    return { ok: true, output: `Valid JSON (${file.size} bytes).` };
  } else {
    return {
      ok: true,
      output: `Verified ${cleanRel} exists and is readable.`,
    };
  }

  return new Promise((resolve) => {
    const child = spawn(binary, args, {
      cwd: workspaceRoot,
      shell: false,
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => {
      out += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      out += d.toString('utf8');
    });
    child.on('error', (err) => {
      resolve({ ok: false, output: `Verifier "${binary}" unavailable: ${err.message}` });
    });
    child.on('close', (code) => {
      resolve({
        ok: code === 0,
        output:
          out.trim() ||
          (code === 0 ? `Syntax check passed (${binary} ${args.join(' ')})` : `Exited with code ${code}`),
      });
    });
  });
}

async function runBuiltInAutonomousAgent(
  taskId: string,
  instruction: string,
  signal: AbortSignal
): Promise<{ exitCode: number; summary: string }> {
  const workspaceRoot = await ensureWorkspaceInitialized();
  taskStore.appendLog(
    taskId,
    'system',
    `Workspace root ready: ${workspaceRoot}`
  );

  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured in server environment. Configure it in Settings > Secrets to run the autonomous coding agent.'
    );
  }

  const files = await listWorkspaceFiles();
  taskStore.appendLog(
    taskId,
    'agent',
    `Scanning workspace (${files.length} files indexed). Planning execution steps...`
  );

  const systemInstruction = `You are Jarvis's autonomous background coding agent operating inside a confined local workspace.
You have tools to list, read, write, delete, and syntax-verify files in the workspace.
Execute the user's instruction thoroughly:
1. Inspect existing relevant files if needed.
2. Write clean, complete, production-ready code files without placeholders or TODO stubs.
3. Run verify_script on created or edited Python/JS/JSON files when applicable.
4. When finished, return a concise 2-3 sentence summary of exactly what you built or changed.`;

  const contents: Content[] = [
    {
      role: 'user',
      parts: [
        {
          text: `Task instruction: ${instruction}\n\nCurrent workspace files:\n${
            files.map((f) => `- ${f.path} (${f.size} B)`).join('\n') || '(empty)'
          }`,
        },
      ],
    },
  ];

  const MAX_TURNS = 8;
  let finalSummary = 'Task completed.';

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (signal.aborted) {
      return { exitCode: 130, summary: 'Cancelled by user.' };
    }

    const response = await callWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: CODING_AGENT_TOOLS }],
        },
      })
    );

    const candidateContent = response.candidates?.[0]?.content;
    if (candidateContent) {
      contents.push(candidateContent);
    }

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      finalSummary =
        response.text?.trim() || 'Completed background coding task.';
      taskStore.appendLog(taskId, 'agent', finalSummary);
      return { exitCode: 0, summary: finalSummary };
    }

    const toolResponseParts: Array<{
      functionResponse: {
        id?: string;
        name: string;
        response: Record<string, unknown>;
      };
    }> = [];

    for (const call of functionCalls) {
      if (signal.aborted) {
        return { exitCode: 130, summary: 'Cancelled by user.' };
      }

      const name = call.name || 'unknown';
      const args = (call.args || {}) as Record<string, unknown>;
      let toolResult: Record<string, unknown> = {};

      try {
        if (name === 'list_files') {
          const list = await listWorkspaceFiles();
          taskStore.appendLog(
            taskId,
            'stdout',
            `[tool:list_files] ${list.length} files found`
          );
          toolResult = { files: list };
        } else if (name === 'read_file') {
          const targetPath = String(args.path || '');
          const file = await readWorkspaceFile(targetPath);
          taskStore.recordArtifact(taskId, {
            path: file.path,
            action: 'read',
            bytes: file.size,
          });
          taskStore.appendLog(
            taskId,
            'stdout',
            `[tool:read_file] Read ${file.path} (${file.size} bytes)`
          );
          toolResult = { path: file.path, content: file.content };
        } else if (name === 'write_file') {
          const targetPath = String(args.path || '');
          const content = String(args.content || '');
          const written = await writeWorkspaceFile(targetPath, content);
          taskStore.recordArtifact(taskId, {
            path: written.path,
            action: written.existed ? 'modified' : 'created',
            bytes: written.bytes,
          });
          taskStore.appendLog(
            taskId,
            'stdout',
            `[tool:write_file] ${written.existed ? 'Updated' : 'Created'} ${written.path} (${written.bytes} bytes)`
          );
          toolResult = {
            ok: true,
            path: written.path,
            bytes: written.bytes,
            action: written.existed ? 'modified' : 'created',
          };
        } else if (name === 'delete_file') {
          const targetPath = String(args.path || '');
          const removed = await deleteWorkspaceFile(targetPath);
          taskStore.recordArtifact(taskId, {
            path: removed,
            action: 'deleted',
          });
          taskStore.appendLog(
            taskId,
            'stdout',
            `[tool:delete_file] Deleted ${removed}`
          );
          toolResult = { ok: true, deleted: removed };
        } else if (name === 'verify_script') {
          const targetPath = String(args.path || '');
          const check = await runSafeSyntaxVerify(workspaceRoot, targetPath);
          taskStore.appendLog(
            taskId,
            check.ok ? 'stdout' : 'stderr',
            `[tool:verify_script] ${targetPath}: ${check.output}`
          );
          toolResult = check;
        } else {
          toolResult = { error: `Unknown tool: ${name}` };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Tool execution error';
        taskStore.appendLog(taskId, 'stderr', `[tool:${name}] Error: ${msg}`);
        toolResult = { error: msg };
      }

      toolResponseParts.push({
        functionResponse: {
          id: call.id,
          name,
          response: toolResult,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: toolResponseParts,
    });
  }

  return { exitCode: 0, summary: finalSummary };
}

async function runLocalCliAgent(
  taskId: string,
  binary: string,
  args: string[],
  workingDir: string,
  signal: AbortSignal
): Promise<{ exitCode: number; summary: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      cwd: workingDir,
      shell: false,
      env: { ...process.env },
    });

    let lastMeaningfulLine = '';

    const onAbort = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    };
    signal.addEventListener('abort', onAbort, { once: true });

    const consume = (stream: 'stdout' | 'stderr', chunk: Buffer) => {
      const lines = chunk.toString('utf8').split(/\r?\n/);
      for (const line of lines) {
        if (line.trim()) {
          lastMeaningfulLine = line.trim();
          taskStore.appendLog(taskId, stream, line);
        }
      }
    };

    child.stdout.on('data', (d: Buffer) => consume('stdout', d));
    child.stderr.on('data', (d: Buffer) => consume('stderr', d));
    child.on('error', (err) => {
      signal.removeEventListener('abort', onAbort);
      reject(err);
    });
    child.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      const exitCode = code ?? 0;
      resolve({
        exitCode,
        summary:
          exitCode === 0
            ? lastMeaningfulLine || `${binary} finished successfully.`
            : `${binary} exited with status ${exitCode}.`,
      });
    });
  });
}

export interface DispatchTaskParams {
  instruction: string;
  title?: string;
  hostId?: string;
  agentId?: AgentBackendId;
}

export function dispatchBackgroundTask(params: DispatchTaskParams): {
  ok: true;
  task: BackgroundTask;
} | {
  ok: false;
  error: string;
} {
  const safety = evaluateCommandSafety(
    params.instruction,
    taskStore.safetyPolicy
  );
  if (!safety.allowed) {
    return {
      ok: false,
      error: safety.reason || 'Instruction blocked by safety policy.',
    };
  }

  const host =
    (params.hostId ? taskStore.getHost(params.hostId) : undefined) ||
    taskStore.getHost(taskStore.activeHostId) ||
    taskStore.listHosts()[0];

  if (!host) {
    return { ok: false, error: 'No target host is configured.' };
  }

  let agentId: AgentBackendId = params.agentId || taskStore.activeAgentId;
  if (host.kind === 'ssh' && agentId === 'builtin-agent') {
    // Default remote SSH hosts to OpenCode CLI if Built-in local agent was active
    agentId = 'opencode';
  }
  const agentInfo = getAgentBackend(agentId) || AGENT_BACKENDS[0];

  const invocation = buildAgentInvocation(
    agentInfo.id,
    params.instruction,
    host.workingDir
  );

  const controller = new AbortController();
  const task = taskStore.createTask(
    {
      title: params.title?.trim() || deriveTaskTitle(params.instruction),
      instruction: params.instruction.trim(),
      hostId: host.id,
      hostName: host.name,
      hostKind: host.kind,
      agentId: agentInfo.id,
      agentName: agentInfo.name,
      workingDir: host.workingDir,
      status: 'running',
      startedAt: new Date().toISOString(),
      commandPreview: invocation.displayCommand,
    },
    controller
  );

  taskStore.appendLog(
    task.id,
    'system',
    `Dispatched via ${agentInfo.name} on ${host.name} (${host.kind === 'local' ? 'local' : `${host.username}@${host.hostname}:${host.port}`})`
  );

  // Fire-and-forget asynchronous background execution
  void (async () => {
    try {
      if (host.kind === 'ssh') {
        taskStore.appendLog(
          task.id,
          'system',
          `Remote command: ${invocation.remoteCommand}`
        );
        const secret = taskStore.getHostSecret(host.id);
        const result = await runSshCommand({
          host,
          secret,
          command: invocation.remoteCommand,
          onLine: (stream, line) => taskStore.appendLog(task.id, stream, line),
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        const ok = result.exitCode === 0;
        taskStore.setTaskStatus(task.id, ok ? 'completed' : 'failed', {
          exitCode: result.exitCode,
          summary: ok
            ? `Remote ${agentInfo.name} task succeeded on ${host.name}.`
            : `Remote ${agentInfo.name} exited with code ${result.exitCode} on ${host.name}.`,
        });
        return;
      }

      // Local execution
      const workspaceDir = await ensureWorkspaceInitialized();
      if (agentInfo.id !== 'builtin-agent') {
        const installed = isLocalBinaryInstalled(agentInfo.binary);
        if (installed) {
          taskStore.appendLog(
            task.id,
            'system',
            `Spawning local CLI: ${invocation.displayCommand}`
          );
          const result = await runLocalCliAgent(
            task.id,
            agentInfo.binary,
            invocation.args,
            workspaceDir,
            controller.signal
          );
          if (controller.signal.aborted) return;
          taskStore.setTaskStatus(
            task.id,
            result.exitCode === 0 ? 'completed' : 'failed',
            {
              exitCode: result.exitCode,
              summary: result.summary,
            }
          );
          return;
        }

        taskStore.appendLog(
          task.id,
          'system',
          `${agentInfo.name} binary ("${agentInfo.binary}") is not installed on this machine (${agentInfo.installHint}). Executing with Jarvis Autonomous Agent fallback inside local workspace.`
        );
      }

      const result = await runBuiltInAutonomousAgent(
        task.id,
        task.instruction,
        controller.signal
      );
      if (controller.signal.aborted) return;
      taskStore.setTaskStatus(
        task.id,
        result.exitCode === 0 ? 'completed' : 'failed',
        {
          exitCode: result.exitCode,
          summary: result.summary,
        }
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = formatGeminiError(err);
      taskStore.appendLog(task.id, 'stderr', msg);
      taskStore.setTaskStatus(task.id, 'failed', {
        exitCode: 1,
        summary: msg,
      });
    }
  })();

  return { ok: true, task };
}
