import { NextRequest, NextResponse } from 'next/server';
import { listWorkspaceFiles, readWorkspaceFile } from '@/lib/workspace';

export async function GET(req: NextRequest) {
  try {
    const filePath = req.nextUrl.searchParams.get('path');
    if (filePath) {
      const file = await readWorkspaceFile(filePath);
      return NextResponse.json({ file });
    }
    const files = await listWorkspaceFiles();
    return NextResponse.json({ files });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to read workspace.',
      },
      { status: 400 }
    );
  }
}
