'use client';

import {
  CheckCircle2,
  Cpu,
  FileCode2,
  FolderOpen,
  Laptop,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AgentBackendId,
  AgentBackendInfo,
  HostTarget,
  WorkspaceFileEntry,
} from '@/lib/types';

interface SshTargetsViewProps {
  hosts: HostTarget[];
  activeHostId: string;
  testingHostId: string | null;
  onSelectHost: (id: string) => void;
  onAddHost: () => void;
  onEditHost: (host: HostTarget) => void;
  onDeleteHost: (id: string) => void;
  onTestHost: (id: string) => void;
}

export function SshTargetsView({
  hosts,
  activeHostId,
  testingHostId,
  onSelectHost,
  onAddHost,
  onEditHost,
  onDeleteHost,
  onTestHost,
}: SshTargetsViewProps) {
  return (
    <section className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold text-zinc-100">
            Execution Targets &amp; SSH Hosts
          </h1>
          <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
            Configure your local workstation or remote Linux/macOS servers over SSH. Jarvis routes spoken and typed coding tasks directly to the active target.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddHost}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 text-sm font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add SSH Target
        </button>
      </div>

      <div className="divide-y divide-white/[0.08] border border-white/[0.08] rounded-xl bg-[#11151D] overflow-hidden">
        {hosts.map((host) => {
          const isActive = host.id === activeHostId;
          const isTesting = testingHostId === host.id;
          return (
            <div
              key={host.id}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2.5">
                  {host.kind === 'local' ? (
                    <Laptop className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Server className="w-4 h-4 text-zinc-300 shrink-0" />
                  )}
                  <h2 className="font-display text-base font-semibold text-zinc-100 truncate">
                    {host.name}
                  </h2>
                  {isActive && (
                    <span className="text-xs font-medium text-amber-400 whitespace-nowrap shrink-0">
                      · Active target
                    </span>
                  )}
                </div>

                <p className="font-mono text-xs text-zinc-400 truncate tabular-nums">
                  {host.kind === 'local'
                    ? `Local sandbox · ${host.workingDir}`
                    : `${host.username}@${host.hostname}:${host.port} · ${host.workingDir} · ${host.authMethod}`}
                </p>

                {host.lastTestMessage && (
                  <p className="flex items-center gap-1.5 text-xs pt-1">
                    {host.lastTestOk ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    )}
                    <span
                      className={
                        host.lastTestOk ? 'text-emerald-300' : 'text-red-300'
                      }
                    >
                      {host.lastTestMessage}
                    </span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onTestHost(host.id)}
                  disabled={isTesting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {isTesting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  {isTesting ? 'Testing...' : 'Test Connection'}
                </button>

                {!isActive && (
                  <button
                    type="button"
                    onClick={() => onSelectHost(host.id)}
                    className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-xs font-medium text-amber-300 hover:bg-amber-500/10 transition-colors whitespace-nowrap shrink-0"
                  >
                    Set Active
                  </button>
                )}

                {host.kind === 'ssh' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEditHost(host)}
                      aria-label={`Edit ${host.name}`}
                      className="p-2 rounded-lg border border-white/10 text-zinc-300 hover:bg-white/[0.06] transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteHost(host.id)}
                      aria-label={`Delete ${host.name}`}
                      className="p-2 rounded-lg border border-white/10 text-zinc-400 hover:text-red-300 hover:border-red-500/40 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface AgentsRegistryViewProps {
  agents: AgentBackendInfo[];
  activeAgentId: AgentBackendId;
  onSelectAgent: (id: AgentBackendId) => void;
}

export function AgentsRegistryView({
  agents,
  activeAgentId,
  onSelectAgent,
}: AgentsRegistryViewProps) {
  return (
    <section className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl font-semibold text-zinc-100">
          Open-Source Coding Agent Backends
        </h1>
        <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
          Choose which coding agent Jarvis dispatches in the background. External CLIs execute natively when installed locally or on remote SSH targets; when unavailable locally, Jarvis automatically runs its bundled autonomous coding agent.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {agents.map((agent) => {
          const isActive = agent.id === activeAgentId;
          return (
            <div
              key={agent.id}
              className={`p-5 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
                isActive
                  ? 'border-amber-500/50 bg-[#151A24]'
                  : 'border-white/[0.08] bg-[#11151D]'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-amber-400 shrink-0" />
                    <h2 className="font-display text-base font-semibold text-zinc-100">
                      {agent.name}
                    </h2>
                  </div>
                  <span
                    className={`text-xs font-mono whitespace-nowrap shrink-0 ${
                      agent.installedLocally
                        ? 'text-emerald-400'
                        : 'text-zinc-400'
                    }`}
                  >
                    {agent.installedLocally
                      ? 'Ready locally'
                      : 'SSH / Local fallback'}
                  </span>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed">
                  {agent.description}
                </p>

                <div className="pt-2 space-y-1 font-mono text-[11px] text-zinc-400">
                  <div className="flex items-center gap-2">
                    <Terminal className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span className="truncate">{agent.installHint}</span>
                  </div>
                  <p className="text-zinc-500">
                    Targets: {agent.supportsLocal ? 'Local' : ''}
                    {agent.supportsLocal && agent.supportsSsh ? ' · ' : ''}
                    {agent.supportsSsh ? 'Remote SSH' : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                <span className="text-xs text-zinc-400">{agent.tagline}</span>
                <button
                  type="button"
                  onClick={() => onSelectAgent(agent.id)}
                  disabled={isActive}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-300 cursor-default'
                      : 'bg-white/[0.08] text-zinc-100 hover:bg-amber-500 hover:text-zinc-950'
                  }`}
                >
                  {isActive ? 'Active Backend' : 'Use Backend'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface WorkspaceBrowserViewProps {
  files: WorkspaceFileEntry[];
  onOpenFile: (path: string) => void;
  onRefresh: () => void;
}

export function WorkspaceBrowserView({
  files,
  onOpenFile,
  onRefresh,
}: WorkspaceBrowserViewProps) {
  return (
    <section className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold text-zinc-100">
            Local Workspace Files
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Inspect scripts, services, and configurations created or modified by Jarvis background agents.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/10 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Files
        </button>
      </div>

      {files.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#11151D] p-12 text-center">
          <FolderOpen className="w-8 h-8 text-zinc-500 mx-auto mb-3" />
          <p className="text-sm text-zinc-300">Workspace directory is empty.</p>
          <p className="text-xs text-zinc-500 mt-1">
            Ask Jarvis to create a script or project file and it will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="border border-white/[0.08] rounded-xl bg-[#11151D] overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs font-medium text-zinc-400">
                <th className="py-3 px-4">File Path</th>
                <th className="py-3 px-4">Language</th>
                <th className="py-3 px-4 text-right">Size</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {files.map((file) => (
                <tr
                  key={file.path}
                  className="hover:bg-white/[0.03] transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-xs text-zinc-100">
                    <span className="inline-flex items-center gap-2">
                      <FileCode2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      {file.path}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-zinc-400">
                    {file.language}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-zinc-400 text-right tabular-nums">
                    {file.size} B
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenFile(file.path)}
                      className="px-3 py-1.5 rounded-lg border border-white/10 text-xs font-medium text-zinc-200 hover:border-amber-500/50 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
