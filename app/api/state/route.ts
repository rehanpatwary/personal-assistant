import { NextRequest, NextResponse } from 'next/server';
import { getAgentBackend } from '@/lib/agent-commands';
import { getAgentBackendsWithStatus } from '@/lib/agent-runner';
import { taskStore } from '@/lib/task-store';
import type { AgentBackendId, SafetyPolicy } from '@/lib/types';
import { listWorkspaceFiles } from '@/lib/workspace';

export async function GET() {
  try {
    const workspaceFiles = await listWorkspaceFiles();
    return NextResponse.json({
      hosts: taskStore.listHosts(),
      agents: getAgentBackendsWithStatus(),
      tasks: taskStore.listTasks(),
      activeHostId: taskStore.activeHostId,
      activeAgentId: taskStore.activeAgentId,
      safetyPolicy: taskStore.safetyPolicy,
      workspaceFiles,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load Jarvis workstation state.',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      activeHostId?: string;
      activeAgentId?: AgentBackendId;
      safetyPolicy?: SafetyPolicy;
    };

    if (body.activeHostId) {
      if (!taskStore.getHost(body.activeHostId)) {
        return NextResponse.json(
          { error: 'Unknown target host.' },
          { status: 400 }
        );
      }
      taskStore.activeHostId = body.activeHostId;
    }

    if (body.activeAgentId) {
      if (!getAgentBackend(body.activeAgentId)) {
        return NextResponse.json(
          { error: 'Unknown coding agent backend.' },
          { status: 400 }
        );
      }
      taskStore.activeAgentId = body.activeAgentId;
    }

    if (
      body.safetyPolicy === 'safe-coding' ||
      body.safetyPolicy === 'full-execution'
    ) {
      taskStore.safetyPolicy = body.safetyPolicy;
    }

    return NextResponse.json({
      activeHostId: taskStore.activeHostId,
      activeAgentId: taskStore.activeAgentId,
      safetyPolicy: taskStore.safetyPolicy,
    });
  } catch {
    return NextResponse.json(
      { error: 'Invalid state update payload.' },
      { status: 400 }
    );
  }
}
