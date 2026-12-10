import { NextRequest, NextResponse } from 'next/server';
import { taskStore } from '@/lib/task-store';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const task = taskStore.cancelTask(id);
  if (!task) {
    return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
  }
  return NextResponse.json({ task });
}
