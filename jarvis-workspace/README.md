# Jarvis Local Workspace

This confined workspace directory is managed by Jarvis background coding agents.
Any files created, edited, or refactored locally appear here in real time.

## Starter Modules
- `src/service.ts` — Sample TypeScript health-check service
- `scripts/system_probe.py` — Lightweight environment probe script

## How the workspace is resolved

`getWorkspaceRoot()` (`lib/workspace.ts`) returns `JARVIS_WORKSPACE_DIR` when that
environment variable is set, and otherwise falls back to `./jarvis-workspace`
inside the project directory. On the first task, `ensureWorkspaceInitialized()`
creates the directory and seeds the starter modules above if it is empty.

Every path the agent touches goes through `resolveConfinedPath()`
(`lib/agent-commands.ts`), which rejects absolute paths and any path that would
resolve outside the workspace root.

## How agents use the workspace

The built-in Jarvis agent runs a multi-step coding loop inside this directory and
has five tools, each bounded to the workspace root:

| Tool | Effect |
| --- | --- |
| `list_files` | Lists every file in the workspace with size and language. |
| `read_file` | Reads a workspace file by relative path. |
| `write_file` | Creates or overwrites a file with complete content. |
| `delete_file` | Removes a file from the workspace. |
| `verify_script` | Runs a non-destructive syntax check on `.py`, `.js`/`.mjs`/`.cjs`, or `.json` files. |

The loop inspects relevant files, writes complete code, verifies what it wrote,
and finishes with a short summary. Every create, modify, delete, and read is
recorded as a task artifact, and each tool call is streamed to the task log.

External CLI agents (OpenCode, Aider, Gemini CLI, Codex CLI, Claude Code) run
with this directory as their working directory. If a selected binary is not on
`PATH`, the task falls back to the built-in agent. Remote SSH targets default to
OpenCode and run against the host's configured working directory instead of this
local workspace.

To use the workspace outside the UI, list files and read one over HTTP:

```bash
curl http://localhost:3000/api/workspace
curl 'http://localhost:3000/api/workspace?path=src/service.ts'
```

## Starter module examples

Both starter modules are plain, dependency-free files you can edit or remove.

`src/service.ts` exports `buildHealthReport(serviceName, startedAtMs)`, which
returns a `ServiceStatus` with service name, health flag, uptime in seconds, and
an ISO timestamp:

```ts
import { buildHealthReport } from './service.ts';

const report = buildHealthReport('jarvis', Date.now() - 5_000);
console.log(report);
// { service: 'jarvis', healthy: true, uptimeSeconds: 5, checkedAt: '...' }
```

Run it locally with the project's TypeScript runner:

```bash
npx tsx -e "import('./jarvis-workspace/src/service.ts').then(m => console.log(m.buildHealthReport('jarvis', Date.now())))"
```

`scripts/system_probe.py` prints the running Python version and platform:

```bash
python3 jarvis-workspace/scripts/system_probe.py
# Python 3.x.y on Linux 6.x.x
```

The same files can be generated on demand by dispatching a background task, for
example "add a unit test file for `src/service.ts`" or "write a Python health
monitor script under `scripts/`". See the root [README.md](../README.md) for
installation and startup steps.
