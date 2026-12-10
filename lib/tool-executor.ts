import { dispatchBackgroundTask } from './agent-runner.ts';
import { taskStore } from './task-store.ts';
import type { AgentBackendId, BackgroundTask } from './types.ts';
import { readWorkspaceFile } from './workspace.ts';

export interface ToolExecutionOutcome {
  response: Record<string, unknown>;
  dispatchedTask?: BackgroundTask;
}

export async function executeJarvisToolCall(
  name: string,
  rawArgs: Record<string, unknown>,
  defaults?: { hostId?: string; agentId?: AgentBackendId }
): Promise<ToolExecutionOutcome> {
  if (name === 'dispatch_coding_task') {
    const instruction = String(rawArgs.instruction || '').trim();
    const title = rawArgs.title ? String(rawArgs.title) : undefined;
    const hostId = rawArgs.hostId
      ? String(rawArgs.hostId)
      : defaults?.hostId || taskStore.activeHostId;
    const agentId = (rawArgs.agentId
      ? String(rawArgs.agentId)
      : defaults?.agentId || taskStore.activeAgentId) as AgentBackendId;

    const result = dispatchBackgroundTask({
      instruction,
      title,
      hostId,
      agentId,
    });

    if (!result.ok) {
      return {
        response: {
          dispatched: false,
          error: result.error,
        },
      };
    }

    return {
      dispatchedTask: result.task,
      response: {
        dispatched: true,
        taskId: result.task.id,
        title: result.task.title,
        hostName: result.task.hostName,
        hostKind: result.task.hostKind,
        agentName: result.task.agentName,
        status: result.task.status,
        note: 'Task is now running asynchronously in the background. Continue conversing naturally with the user.',
      },
    };
  }

  if (name === 'check_task_status') {
    const taskId = String(rawArgs.taskId || '').trim();
    const task = taskStore.getTask(taskId);
    if (!task) {
      return {
        response: { found: false, error: `No task found with ID ${taskId}.` },
      };
    }
    return {
      response: {
        found: true,
        taskId: task.id,
        title: task.title,
        status: task.status,
        hostName: task.hostName,
        agentName: task.agentName,
        summary: task.summary ?? null,
        exitCode: task.exitCode ?? null,
        artifacts: task.artifacts,
        recentLogs: task.logs.slice(-8).map((l) => `[${l.stream}] ${l.text}`),
      },
    };
  }

  if (name === 'list_active_tasks') {
    const filter = String(rawArgs.statusFilter || 'all').toLowerCase();
    const all = taskStore.listTasks();
    const filtered =
      filter === 'all' ? all : all.filter((t) => t.status === filter);

    return {
      response: {
        totalCount: all.length,
        tasks: filtered.slice(0, 10).map((t) => ({
          taskId: t.id,
          title: t.title,
          status: t.status,
          hostName: t.hostName,
          agentName: t.agentName,
          summary: t.summary ?? null,
        })),
      },
    };
  }

  if (name === 'cancel_background_task') {
    const taskId = String(rawArgs.taskId || '').trim();
    const cancelled = taskStore.cancelTask(taskId);
    if (!cancelled) {
      return {
        response: { cancelled: false, error: `Task ${taskId} not found.` },
      };
    }
    return {
      response: {
        cancelled: true,
        taskId: cancelled.id,
        status: cancelled.status,
      },
    };
  }

  if (name === 'inspect_workspace_file') {
    const filePath = String(rawArgs.filePath || '').trim();
    try {
      const file = await readWorkspaceFile(filePath);
      const preview =
        file.content.length > 4000
          ? `${file.content.slice(0, 4000)}\n... [truncated]`
          : file.content;
      return {
        response: {
          found: true,
          path: file.path,
          size: file.size,
          content: preview,
        },
      };
    } catch (err) {
      return {
        response: {
          found: false,
          error: err instanceof Error ? err.message : 'Unable to read file.',
        },
      };
    }
  }

  return {
    response: { error: `Unknown tool: ${name}` },
  };
}
