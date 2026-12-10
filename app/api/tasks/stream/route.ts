import { taskStore, type TaskStoreEvent } from '@/lib/task-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const encoder = new TextEncoder();

  let cleanup: (() => void) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      const onUpdate = (event: TaskStoreEvent) => {
        send(event);
      };

      taskStore.events.on('update', onUpdate);

      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
        } catch {
          // ignore
        }
      }, 15000);

      cleanup = () => {
        clearInterval(keepalive);
        taskStore.events.off('update', onUpdate);
      };

      // Send immediate snapshot sync
      send({
        type: 'sync',
        tasks: taskStore.listTasks(),
        hosts: taskStore.listHosts(),
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
