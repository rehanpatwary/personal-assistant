'use client';

import { useState } from 'react';
import { Check, Copy, FileCode2, X } from 'lucide-react';

export interface OpenedWorkspaceFile {
  path: string;
  content: string;
  size: number;
  language: string;
}

interface WorkspaceDrawerProps {
  file: OpenedWorkspaceFile | null;
  loading: boolean;
  onClose: () => void;
}

export function WorkspaceDrawer({
  file,
  loading,
  onClose,
}: WorkspaceDrawerProps) {
  const [copied, setCopied] = useState(false);

  if (!file && !loading) return null;

  async function handleCopy() {
    if (!file) return;
    try {
      await navigator.clipboard.writeText(file.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  }

  const lines = file ? file.content.split('\n') : [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-label={file ? `Inspect file ${file.path}` : 'Loading workspace file'}
    >
      <div className="w-full max-w-2xl h-full bg-[#11151D] border-l border-white/10 flex flex-col">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode2 className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <p className="font-mono text-sm text-zinc-100 truncate">
                {file?.path || 'Loading...'}
              </p>
              {file && (
                <p className="text-xs text-zinc-400 font-mono tabular-nums">
                  {file.language} · {lines.length} lines · {file.size} B
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {file && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 border border-white/10 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close file inspector"
              className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#090B10] p-4 font-mono text-xs leading-relaxed">
          {loading ? (
            <div className="text-zinc-400 py-8 text-center">
              Loading file contents...
            </div>
          ) : (
            <table className="w-full border-collapse">
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx} className="hover:bg-white/[0.03]">
                    <td className="select-none pr-4 text-right text-zinc-600 tabular-nums align-top w-10">
                      {idx + 1}
                    </td>
                    <td className="text-zinc-200 whitespace-pre-wrap break-all">
                      {line || ' '}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
