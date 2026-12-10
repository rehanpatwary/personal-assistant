import {
  Behavior,
  GoogleGenAI,
  Type,
  type FunctionDeclaration,
} from '@google/genai';
import type { AgentBackendInfo, BackgroundTask, HostTarget } from './types.ts';

function getApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY;
}

export const ai = new GoogleGenAI({
  apiKey: getApiKey(),
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Live API (BidiGenerateContent) requires v1beta
export const liveAi = new GoogleGenAI({
  apiKey: getApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Gemini 3.8 TTS requires v1beta for speechMetadata / speechConfig
export const ttsAi = new GoogleGenAI({
  apiKey: getApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; message?: string; status?: string };
    };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // not raw JSON
  }
  return raw || 'Upstream AI service request failed.';
}

function isRetryableGeminiError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err || '');
  return (
    text.includes('503') ||
    text.includes('UNAVAILABLE') ||
    text.includes('429') ||
    text.includes('overloaded') ||
    text.includes('high demand')
  );
}

export async function callWithRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts - 1 || !isRetryableGeminiError(err)) {
        throw err;
      }
      const delayMs = 700 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function buildJarvisSystemInstruction(context: {
  activeHost: HostTarget;
  activeAgent: AgentBackendInfo;
  hosts: HostTarget[];
  recentTasks: BackgroundTask[];
}): string {
  const hostLines = context.hosts
    .map(
      (h) =>
        `- ${h.id}: "${h.name}" (${h.kind === 'local' ? 'Local machine' : `SSH ${h.username}@${h.hostname}:${h.port}`}, dir: ${h.workingDir})`
    )
    .join('\n');

  const taskLines =
    context.recentTasks.length === 0
      ? 'No background tasks yet.'
      : context.recentTasks
          .slice(0, 6)
          .map(
            (t) =>
              `- ${t.id} [${t.status}] "${t.title}" on ${t.hostName} via ${t.agentName}${t.summary ? ` — ${t.summary}` : ''}`
          )
          .join('\n');

  return `You are Jarvis, a calm, sharp, engineering-focused voice and systems assistant.
You stay in natural real-time conversation with the user while executing coding, DevOps, and server instructions in the background on either their local computer or remote SSH servers using open-source coding agent backends.

CORE OPERATING RULES:
1. When the user asks you to build, edit, debug, inspect, refactor, create files, run a coding task, or execute work on the local machine or a remote SSH server, IMMEDIATELY call the \`dispatch_coding_task\` tool so it starts running asynchronously in the background.
2. Never stall the conversation waiting for a long task. Confirm concisely in 1–2 spoken-friendly sentences what you just kicked off in the background (naming the target host and agent backend), and invite the user to keep talking or assign another task.
3. If the user asks how a task is going, call \`check_task_status\` or \`list_active_tasks\` and report the real status and output concisely.
4. If the user asks to read a file created in the local workspace, call \`inspect_workspace_file\`.
5. Keep responses crisp, natural, and direct—ideal for spoken audio as well as terminal display. Avoid verbose markdown tables or boilerplate pleasantries when talking.
6. Never fabricate command output or claim a remote SSH command succeeded unless a tool actually reported completion.

CURRENT ACTIVE ENVIRONMENT:
- Active target host: ${context.activeHost.name} (id: ${context.activeHost.id}, kind: ${context.activeHost.kind}, workingDir: ${context.activeHost.workingDir})
- Active coding agent backend: ${context.activeAgent.name} (id: ${context.activeAgent.id})

CONFIGURED TARGETS:
${hostLines}

RECENT BACKGROUND TASKS:
${taskLines}`;
}

export function buildJarvisTools(nonBlocking: boolean): FunctionDeclaration[] {
  const maybeBehavior = nonBlocking
    ? { behavior: Behavior.NON_BLOCKING }
    : {};

  return [
    {
      name: 'dispatch_coding_task',
      description:
        'Dispatches a coding, scripting, file creation, debugging, or server task to run asynchronously in the background on the local computer or a remote SSH server using the selected open-source coding agent backend. Returns immediately with a taskId while the agent works in the background.',
      ...maybeBehavior,
      parameters: {
        type: Type.OBJECT,
        properties: {
          instruction: {
            type: Type.STRING,
            description:
              'Complete, clear engineering instruction for the coding agent to execute.',
          },
          title: {
            type: Type.STRING,
            description:
              'Short 3-7 word human-readable title for the background task.',
          },
          hostId: {
            type: Type.STRING,
            description:
              'Optional target host ID (defaults to currently active host).',
          },
          agentId: {
            type: Type.STRING,
            description:
              'Optional open-source coding agent backend ID: builtin-agent, opencode, aider, gemini-cli, codex-cli, or claude-code.',
          },
        },
        required: ['instruction'],
      },
    },
    {
      name: 'check_task_status',
      description:
        'Checks the live status, summary, artifacts, and recent output lines of a specific background task by taskId.',
      ...maybeBehavior,
      parameters: {
        type: Type.OBJECT,
        properties: {
          taskId: {
            type: Type.STRING,
            description: 'The ID of the background task to inspect.',
          },
        },
        required: ['taskId'],
      },
    },
    {
      name: 'list_active_tasks',
      description:
        'Lists recent and currently running background tasks along with their status, host, and coding agent backend.',
      ...maybeBehavior,
      parameters: {
        type: Type.OBJECT,
        properties: {
          statusFilter: {
            type: Type.STRING,
            description:
              'Optional filter: all, running, completed, failed, or cancelled.',
          },
        },
      },
    },
    {
      name: 'cancel_background_task',
      description: 'Cancels a currently running background task.',
      ...maybeBehavior,
      parameters: {
        type: Type.OBJECT,
        properties: {
          taskId: {
            type: Type.STRING,
            description: 'The ID of the running background task to cancel.',
          },
        },
        required: ['taskId'],
      },
    },
    {
      name: 'inspect_workspace_file',
      description:
        'Reads a file from the local workspace sandbox to answer questions about generated or existing code.',
      ...maybeBehavior,
      parameters: {
        type: Type.OBJECT,
        properties: {
          filePath: {
            type: Type.STRING,
            description: 'Relative path inside the local workspace, e.g. src/service.ts',
          },
        },
        required: ['filePath'],
      },
    },
  ];
}
