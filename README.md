# Jarvis — Voice & SSH Coding Agent

Always-on voice assistant that converses in real time while executing local and remote SSH coding agent tasks in the background. Speak or type a task, keep talking, and Jarvis dispatches non-interactive coding agents that write files into a confined local workspace or run over SSH on a remote host.

## Features

- **Real-time voice console** — live Gemini audio session for continuous two-way conversation, with optional wake-word gating (`parseWakeWord`).
- **Background coding tasks** — each task runs asynchronously with streamed logs and an artifact list, so the chat stays responsive while agents work.
- **Pluggable agent backends** — OpenCode, Aider, Gemini CLI, Codex CLI, and Claude Code CLI run locally or over SSH, with a bundled built-in agent as the zero-setup default.
- **Local confined workspace** — a sandboxed directory that background agents read and write; see [jarvis-workspace/README.md](jarvis-workspace/README.md).
- **Remote SSH targets** — add hosts with password or key-file auth and dispatch tasks to them.
- **Safety policy** — destructive commands (fork bombs, disk wipes, metadata-endpoint access, pipe-to-shell) are blocked before dispatch, with a stricter `safe-coding` mode.

## Prerequisites

- Node.js 20 or newer.
- [Bun](https://bun.sh) (the lockfile is `bun.lock`); npm works too.
- A Gemini API key for the voice console and the built-in agent.
- Optional: `python3` for `verify_script` on Python files, and any CLI agent binaries you want to use (`npm install -g opencode-ai`, `pip install aider-chat`, `npm install -g @google/gemini-cli`, `npm install -g @openai/codex`, `npm install -g @anthropic-ai/claude-code`). Missing binaries fall back to the built-in agent.

## Install

```bash
bun install
# or: npm install
```

Copy the environment template and fill it in:

```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Gemini API key used by the voice console and the built-in autonomous agent. |
| `APP_URL` | No | Public URL of the deployment; used for self-referential links and callbacks. |
| `JARVIS_WORKSPACE_DIR` | No | Absolute path for the confined local workspace. Defaults to `./jarvis-workspace` inside the project. |
| `JARVIS_SSH_DEFAULT_KEY_PATH` | No | Server-side path to an SSH private key, used for hosts configured with key-file auth. |
| `PORT` | No | Port the HTTP and WebSocket server listens on. Defaults to `3000`. |

## Run

```bash
bun run dev     # tsx server.ts — Next.js plus the /api/live-ws WebSocket server
bun run build   # next build
bun run start   # node server.ts (production)
bun run lint    # eslint .
```

`server.ts` serves the Next.js app and upgrades `/api/live-ws` to the voice session. Open `http://localhost:3000` and allow microphone access when prompted.

## Verify the setup

- The terminal prints `> Jarvis server ready on http://0.0.0.0:3000`.
- The dashboard lists the built-in agent and any CLI agents found on `PATH`.
- The workspace drawer lists the starter files seeded on first launch (`src/service.ts`, `scripts/system_probe.py`).

## Getting started

1. Open the workstation and confirm the built-in agent is selected as the active backend.
2. Send a task — spoken or typed — with the command composer, or use one of the on-screen starter prompts (for example, build a Python health-monitor script or add tests to `src/service.ts`).
3. Watch the task in the background task panel: it streams agent logs and records every file created, modified, or deleted.
4. Open the workspace drawer to view results. See [jarvis-workspace/README.md](jarvis-workspace/README.md) for how the workspace is laid out and how the agent uses it.

## HTTP API

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/chat` | POST | Send a conversation message to the assistant. |
| `/api/live-ws` | WebSocket | Real-time voice session. |
| `/api/state` | GET | Current hosts, agents, tasks, and safety policy. |
| `/api/tasks` | GET/POST | List tasks or dispatch a background coding task. |
| `/api/tasks/[id]` | GET | Task detail with logs and artifacts. |
| `/api/tasks/stream` | GET | Server-sent stream of task updates. |
| `/api/workspace` | GET | List workspace files, or read one via `?path=`. |
| `/api/hosts` | GET/POST | List or add host targets. |
| `/api/hosts/[id]` | GET/DELETE | Read or remove a host. |
| `/api/hosts/test` | POST | Test connectivity to a host. |
| `/api/tts` | POST | Text-to-speech synthesis. |
