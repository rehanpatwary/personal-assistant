import { NextRequest, NextResponse } from 'next/server';
import { validateHostInput } from '@/lib/agent-commands';
import { taskStore } from '@/lib/task-store';
import type { HostSecretInput, SshAuthMethod } from '@/lib/types';

export async function GET() {
  return NextResponse.json({ hosts: taskStore.listHosts() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      id?: string;
      name?: string;
      hostname?: string;
      port?: number | string;
      username?: string;
      workingDir?: string;
      authMethod?: SshAuthMethod;
      keyPath?: string;
      notes?: string;
      secret?: HostSecretInput;
    };

    const portNum =
      typeof body.port === 'number' ? body.port : Number(body.port || 22);
    const authMethod: SshAuthMethod = body.authMethod || 'key-file';

    const validation = validateHostInput({
      name: body.name || '',
      kind: 'ssh',
      hostname: body.hostname || '',
      port: portNum,
      username: body.username || '',
      workingDir: body.workingDir || '',
      authMethod,
      keyPath: body.keyPath,
    });

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: 'Please correct the highlighted SSH target fields.',
          fieldErrors: validation.errors,
        },
        { status: 400 }
      );
    }

    const saved = taskStore.upsertHost(
      {
        id: body.id,
        name: body.name!.trim(),
        kind: 'ssh',
        hostname: body.hostname!.trim(),
        port: portNum,
        username: body.username!.trim(),
        workingDir: body.workingDir!.trim(),
        authMethod,
        keyPath: body.keyPath?.trim() || undefined,
        notes: body.notes?.trim() || undefined,
      },
      body.secret
    );

    return NextResponse.json({ host: saved }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid SSH target payload.' },
      { status: 400 }
    );
  }
}
