import { NextRequest, NextResponse } from 'next/server';
import { dispatchBackgroundTask } from '@/lib/agent-runner';
import { taskStore } from '@/lib/task-store';
import type { AgentBackendId } from '@/lib/types';

export async function GET() {
  return NextResponse.json({ tasks: taskStore.listTasks() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      instruction?: string;
      title?: string;
      hostId?: string;
      agentId?: AgentBackendId;
    };

    const instruction = (body.instruction || '').trim();
    if (!instruction) {
      return NextResponse.json(
        { error: 'Task instruction is required.' },
        { status: 400 }
      );
    }

    const result = dispatchBackgroundTask({
      instruction,
      title: body.title,
      hostId: body.hostId,
      agentId: body.agentId,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ task: result.task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid task dispatch payload.' },
      { status: 400 }
    );
  }
}
