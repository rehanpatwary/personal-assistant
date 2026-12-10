import { NextRequest, NextResponse } from 'next/server';
import { testSshConnection } from '@/lib/ssh-client';
import { taskStore } from '@/lib/task-store';
import type { HostSecretInput } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      hostId?: string;
      secret?: HostSecretInput;
    };

    if (!body.hostId) {
      return NextResponse.json(
        { error: 'hostId is required.' },
        { status: 400 }
      );
    }

    const host = taskStore.getHost(body.hostId);
    if (!host) {
      return NextResponse.json({ error: 'Host not found.' }, { status: 404 });
    }

    if (host.kind === 'local') {
      const updated = taskStore.updateHostTestResult(
        host.id,
        true,
        'Local workspace active and writable'
      );
      return NextResponse.json({
        ok: true,
        latencyMs: 1,
        message: 'Local workspace active and writable',
        host: updated,
      });
    }

    const secret = body.secret || taskStore.getHostSecret(host.id);
    const result = await testSshConnection(host, secret);
    const updated = taskStore.updateHostTestResult(
      host.id,
      result.ok,
      result.message
    );

    return NextResponse.json({
      ...result,
      host: updated,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : 'Failed to test SSH connection.',
      },
      { status: 500 }
    );
  }
}
