'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileCode2,
  Loader2,
  Play,
  Plus,
  Square,
  Terminal,
  XCircle,
} from 'lucide-react';
import type { BackgroundTask, TaskStatus } from '@/lib/types';

interface BackgroundTasksPanelProps {
  tasks: BackgroundTask[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onCancelTask: (taskId: string) => void;
  onOpenArtifact: (filePath: string) => void;
  onDispatchDirectTask?: (instruction: string) => Promise<string | null>;
}

type FilterTab = 'all' | 'running' | 'completed' | 'failed';

function formatShortTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function StatusLabel({ status }: { status: TaskStatus }) {
  if (status === 'running' || status === 'queued') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap shrink-0">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Running
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Completed
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 whitespace-nowrap shrink-0">
        <Square className="w-3 h-3" />
        Cancelled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400 whitespace-nowrap shrink-0">
      <XCircle className="w-3.5 h-3.5" />
      Failed
    </span>
  );
}

export function BackgroundTasksPanel({
  tasks,
  selectedTaskId,
  onSelectTask,
  onCancelTask,
  onOpenArtifact,
  onDispatchDirectTask,
}: BackgroundTasksPanelProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  async function handleQuickDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!onDispatchDirectTask || !quickPrompt.trim()) return;
    setQuickError(null);
    setDispatching(true);
    try {
      const err = await onDispatchDirectTask(quickPrompt.trim());
      if (err) {
        setQuickError(err);
      } else {
        setQuickPrompt('');
        setQuickOpen(false);
      }
    } finally {
      setDispatching(false);
    }
  }

  const runningCount = tasks.filter(
    (t) => t.status === 'running' || t.status === 'queued'
  ).length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const failedCount = tasks.filter(
    (t) => t.status === 'failed' || t.status === 'cancelled'
  ).length;

  const filteredTasks = tasks.filter((task) => {
    if (filter === 'all') return true;
    if (filter === 'running') {
      return task.status === 'running' || task.status === 'queued';
    }
    if (filter === 'completed') return task.status === 'completed';
    return task.status === 'failed' || task.status === 'cancelled';
  });

  const selectedTask =
    tasks.find((t) => t.id === selectedTaskId) ||
    filteredTasks[0] ||
    tasks[0] ||
    null;

  const logCount = selectedTask?.logs.length ?? 0;

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [logCount, selectedTask?.id]);

  return (
    <aside
      aria-label="Background agent tasks"
      className="flex flex-col h-full min-h-0 bg-[#11151D] border-l border-white/[0.08]"
    >
      {/* Header & Filter Bar */}
      <div className="px-4 py-3.5 border-b border-white/[0.08] space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="font-display text-sm font-semibold text-zinc-100">
              Background Tasks
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {runningCount} active · {tasks.length} total
            </span>
            {onDispatchDirectTask && (
              <button
                type="button"
                onClick={() => {
                  setQuickOpen((v) => !v);
                  setQuickError(null);
                }}
                aria-expanded={quickOpen}
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Run Task
              </button>
            )}
          </div>
        </div>

        {quickOpen && (
          <form onSubmit={handleQuickDispatch} className="space-y-2 pt-1">
            <div className="flex items-center gap-2">
              <label htmlFor="direct-task-input" className="sr-only">
                Direct background task instruction
              </label>
              <input
                id="direct-task-input"
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="Direct coding or SSH agent instruction..."
                className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#090B10] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
              />
              <button
                type="submit"
                disabled={dispatching || !quickPrompt.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3 h-3" />
                Run
              </button>
            </div>
            {quickError && (
              <p role="alert" className="text-xs text-red-400">
                {quickError}
              </p>
            )}
          </form>
        )}

        <div
          role="tablist"
          aria-label="Filter background tasks"
          className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#090B10] border border-white/[0.06]"
        >
          {(
            [
              { id: 'all', label: 'All', count: tasks.length },
              { id: 'running', label: 'Active', count: runningCount },
              { id: 'completed', label: 'Done', count: completedCount },
              { id: 'failed', label: 'Failed', count: failedCount },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                filter === tab.id
                  ? 'bg-[#1A202C] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
      </div>

      {/* Task Queue List */}
      <div
        className="max-h-[34%] min-h-[120px] overflow-y-auto divide-y divide-white/[0.06] border-b border-white/[0.08]"
        data-testid="task-queue-list"
      >
        {filteredTasks.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-xs text-zinc-400">
              {tasks.length === 0
                ? 'No background tasks dispatched yet. Speak or type an instruction and Jarvis will run it here while you talk.'
                : `No ${filter} tasks in this session.`}
            </p>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isSelected = selectedTask?.id === task.id;
            return (
              <div
                key={task.id}
                className={`px-4 py-3 transition-colors ${
                  isSelected ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTask(task.id)}
                    className="text-left min-w-0 flex-1 focus:outline-none focus-visible:underline"
                  >
                    <p className="text-xs font-medium text-zinc-100 truncate">
                      {task.title}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-400 font-mono truncate tabular-nums">
                      {task.hostName} · {task.agentName} ·{' '}
                      {formatShortTime(task.createdAt)}
                    </p>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <StatusLabel status={task.status} />
                    {(task.status === 'running' || task.status === 'queued') && (
                      <button
                        type="button"
                        onClick={() => onCancelTask(task.id)}
                        aria-label={`Cancel task ${task.title}`}
                        className="px-2 py-1 rounded text-[11px] font-medium text-zinc-300 border border-white/10 hover:border-red-400/50 hover:text-red-300 transition-colors whitespace-nowrap shrink-0"
                      >
                        Stop
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Live Terminal Stream for Selected Task */}
      <div className="flex-1 min-h-0 flex flex-col bg-[#090B10]">
        {selectedTask ? (
          <>
            <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#0D1017] shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-zinc-300 truncate">
                  {selectedTask.commandPreview}
                </span>
                {selectedTask.exitCode !== undefined &&
                  selectedTask.exitCode !== null && (
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
                      exit {selectedTask.exitCode}
                    </span>
                  )}
              </div>

              {selectedTask.artifacts.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {selectedTask.artifacts
                    .filter((a) => a.action !== 'deleted')
                    .map((artifact) => (
                      <button
                        key={`${artifact.action}-${artifact.path}`}
                        type="button"
                        onClick={() => onOpenArtifact(artifact.path)}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-white/10 bg-[#151A24] text-[11px] font-mono text-zinc-200 hover:border-amber-500/50 hover:text-amber-300 transition-colors"
                      >
                        <FileCode2 className="w-3 h-3 text-amber-400" />
                        <span>{artifact.path}</span>
                        <span className="text-zinc-500">{artifact.action}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>

            <div
              className="flex-1 overflow-y-auto px-4 py-3 font-mono text-[11.5px] leading-relaxed space-y-1.5"
              data-testid="task-terminal-logs"
            >
              {selectedTask.logs.map((line) => (
                <div key={line.id} className="flex items-start gap-2.5">
                  <span className="text-zinc-600 select-none tabular-nums shrink-0">
                    {formatShortTime(line.timestamp)}
                  </span>
                  <span
                    className={
                      line.stream === 'stderr'
                        ? 'text-red-400 break-words whitespace-pre-wrap'
                        : line.stream === 'system'
                          ? 'text-zinc-400 break-words whitespace-pre-wrap'
                          : line.stream === 'agent'
                            ? 'text-amber-300 break-words whitespace-pre-wrap'
                            : 'text-zinc-200 break-words whitespace-pre-wrap'
                    }
                  >
                    {line.text}
                  </span>
                </div>
              ))}
              <div ref={logEndRef} />
            </div>

            {selectedTask.summary && (
              <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#0D1017] text-xs text-zinc-300 shrink-0">
                {selectedTask.summary}
              </div>
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-zinc-500">
            <Terminal className="w-6 h-6 mb-2 text-zinc-600" />
            <p className="text-xs max-w-[260px] leading-relaxed">
              Live stdout, agent steps, and created workspace files stream here in real time while you keep conversing with Jarvis.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
