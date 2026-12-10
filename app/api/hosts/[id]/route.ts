import { NextRequest, NextResponse } from 'next/server';
import { taskStore } from '@/lib/task-store';

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (id === 'local-workstation') {
    return NextResponse.json(
      { error: 'Local Workstation cannot be deleted.' },
      { status: 400 }
    );
  }
  const deleted = taskStore.deleteHost(id);
  if (!deleted) {
    return NextResponse.json({ error: 'Host not found.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
