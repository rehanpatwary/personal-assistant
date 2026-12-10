import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveConfinedPath } from './agent-commands.ts';
import type { WorkspaceFileEntry } from './types.ts';

export function getWorkspaceRoot(): string {
  const envDir = process.env.JARVIS_WORKSPACE_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }
  return path.resolve(process.cwd(), 'jarvis-workspace');
}

const STARTER_FILES: Record<string, string> = {
  'README.md': `# Jarvis Local Workspace

This confined workspace directory is managed by Jarvis background coding agents.
Any files created, edited, or refactored locally appear here in real time.

## Starter Modules
- \`src/service.ts\` — Sample TypeScript health-check service
- \`scripts/system_probe.py\` — Lightweight environment probe script
`,
  'src/service.ts': `export interface ServiceStatus {
  service: string;
  healthy: boolean;
  uptimeSeconds: number;
  checkedAt: string;
}

export function buildHealthReport(serviceName: string, startedAtMs: number): ServiceStatus {
  const now = Date.now();
  return {
    service: serviceName,
    healthy: true,
    uptimeSeconds: Math.max(0, Math.floor((now - startedAtMs) / 1000)),
    checkedAt: new Date(now).toISOString(),
  };
}
`,
  'scripts/system_probe.py': `"""Lightweight workspace probe script."""
import platform
import sys

def main() -> None:
    print(f"Python {sys.version.split()[0]} on {platform.system()} {platform.release()}")

if __name__ == "__main__":
    main()
`,
};

let initialized = false;

export async function ensureWorkspaceInitialized(): Promise<string> {
  const root = getWorkspaceRoot();
  await fs.mkdir(root, { recursive: true });
  if (!initialized) {
    const entries = await fs.readdir(root);
    if (entries.length === 0) {
      for (const [relPath, content] of Object.entries(STARTER_FILES)) {
        const target = resolveConfinedPath(root, relPath);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, content, 'utf8');
      }
    }
    initialized = true;
  }
  return root;
}

function detectLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.ts': 'typescript',
    '.tsx': 'typescript',
    '.js': 'javascript',
    '.jsx': 'javascript',
    '.py': 'python',
    '.sh': 'bash',
    '.json': 'json',
    '.md': 'markdown',
    '.yml': 'yaml',
    '.yaml': 'yaml',
    '.sql': 'sql',
    '.go': 'go',
    '.rs': 'rust',
    '.css': 'css',
    '.html': 'html',
  };
  return map[ext] || 'text';
}

export async function listWorkspaceFiles(): Promise<WorkspaceFileEntry[]> {
  const root = await ensureWorkspaceInitialized();
  const results: WorkspaceFileEntry[] = [];

  async function walk(dir: string) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') {
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const stat = await fs.stat(fullPath);
        const rel = path.relative(root, fullPath).split(path.sep).join('/');
        results.push({
          path: rel,
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
          language: detectLanguage(rel),
        });
      }
    }
  }

  await walk(root);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

export async function readWorkspaceFile(relativePath: string): Promise<{
  path: string;
  content: string;
  size: number;
  language: string;
}> {
  const root = await ensureWorkspaceInitialized();
  const fullPath = resolveConfinedPath(root, relativePath);
  const content = await fs.readFile(fullPath, 'utf8');
  const rel = path.relative(root, fullPath).split(path.sep).join('/');
  return {
    path: rel,
    content,
    size: Buffer.byteLength(content, 'utf8'),
    language: detectLanguage(rel),
  };
}

export async function writeWorkspaceFile(
  relativePath: string,
  content: string
): Promise<{ path: string; bytes: number; existed: boolean }> {
  const root = await ensureWorkspaceInitialized();
  const fullPath = resolveConfinedPath(root, relativePath);
  let existed = false;
  try {
    await fs.access(fullPath);
    existed = true;
  } catch {
    existed = false;
  }
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, content, 'utf8');
  const rel = path.relative(root, fullPath).split(path.sep).join('/');
  return {
    path: rel,
    bytes: Buffer.byteLength(content, 'utf8'),
    existed,
  };
}

export async function deleteWorkspaceFile(relativePath: string): Promise<string> {
  const root = await ensureWorkspaceInitialized();
  const fullPath = resolveConfinedPath(root, relativePath);
  await fs.unlink(fullPath);
  return path.relative(root, fullPath).split(path.sep).join('/');
}
