'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Cpu,
  FileCode2,
  Laptop,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Server,
  Shield,
  Terminal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Markdown from 'react-markdown';
import { BackgroundTasksPanel } from '@/components/BackgroundTasksPanel';
import {
  AgentsRegistryView,
  SshTargetsView,
  WorkspaceBrowserView,
} from '@/components/HostsAndAgentsViews';
import { SshHostModal } from '@/components/SshHostModal';
import { VoiceAcousticRing } from '@/components/VoiceAcousticRing';
import {
  WorkspaceDrawer,
  type OpenedWorkspaceFile,
} from '@/components/WorkspaceDrawer';
import { useJarvisVoice } from '@/hooks/use-jarvis-voice';
import type {
  AgentBackendId,
  AgentBackendInfo,
  BackgroundTask,
  ConversationMessage,
  HostTarget,
  SafetyPolicy,
  TaskLogLine,
  WorkspaceFileEntry,
} from '@/lib/types';

export interface InitialWorkstationData {
  hosts: HostTarget[];
  agents: AgentBackendInfo[];
  tasks: BackgroundTask[];
  activeHostId: string;
  activeAgentId: AgentBackendId;
  safetyPolicy: SafetyPolicy;
  workspaceFiles: WorkspaceFileEntry[];
}

type MainNavTab = 'console' | 'hosts' | 'agents' | 'workspace';
type MobileConsolePane = 'voice' | 'tasks' | 'targets';

const VOICE_PRESETS = ['Fenrir', 'Charon', 'Kore', 'Puck', 'Zephyr'] as const;

const QUICK_STARTERS = [
  {
    label: 'Build system health script',
    prompt:
      'Create a Python script scripts/health_monitor.py in the local workspace that checks Python runtime, CPU count, and disk usage as JSON, and let us keep chatting while you write it.',
  },
  {
    label: 'Add unit tests to service.ts',
    prompt:
      'Inspect src/service.ts and add a comprehensive unit test file src/service.test.ts in the background.',
  },
  {
    label: 'Generate SSH deploy checklist',
    prompt:
      'Write a clean bash deployment script scripts/deploy_check.sh that validates git status, environment variables, and port readiness.',
  },
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function JarvisWorkstation({
  initialData,
}: {
  initialData: InitialWorkstationData;
}) {
  const [navTab, setNavTab] = useState<MainNavTab>('console');
  const [mobilePane, setMobilePane] = useState<MobileConsolePane>('voice');

  const [hosts, setHosts] = useState<HostTarget[]>(initialData.hosts);
  const [agents, setAgents] = useState<AgentBackendInfo[]>(initialData.agents);
  const [tasks, setTasks] = useState<BackgroundTask[]>(initialData.tasks);
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFileEntry[]>(
    initialData.workspaceFiles
  );
  const [activeHostId, setActiveHostId] = useState<string>(
    initialData.activeHostId
  );
  const [activeAgentId, setActiveAgentId] = useState<AgentBackendId>(
    initialData.activeAgentId
  );
  const [safetyPolicy, setSafetyPolicy] = useState<SafetyPolicy>(
    initialData.safetyPolicy
  );

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(
    initialData.tasks[0]?.id ?? null
  );
  const [voiceName, setVoiceName] = useState<string>('Fenrir');
  const [autoSpeakReplies, setAutoSpeakReplies] = useState<boolean>(false);

  const [messages, setMessages] = useState<ConversationMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: 'Jarvis is standing by. Activate the always-on microphone or send a command below — I will converse with you in real time while your coding agents run in the background.',
      timestamp: new Date().toISOString(),
      source: 'text',
    },
  ]);

  const [inputText, setInputText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [hostModalOpen, setHostModalOpen] = useState(false);
  const [editingHost, setEditingHost] = useState<HostTarget | null>(null);
  const [testingHostId, setTestingHostId] = useState<string | null>(null);

  const [openedFile, setOpenedFile] = useState<OpenedWorkspaceFile | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);

  const activeHost =
    hosts.find((h) => h.id === activeHostId) || hosts[0];
  const activeAgent =
    agents.find((a) => a.id === activeAgentId) || agents[0];

  const runningTaskCount = tasks.filter(
    (t) => t.status === 'running' || t.status === 'queued'
  ).length;

  const appendMessage = useCallback((msg: Omit<ConversationMessage, 'id' | 'timestamp'>) => {
    setMessages((prev) => [
      ...prev,
      {
        ...msg,
        id: makeId('msg'),
        timestamp: new Date().toISOString(),
      },
    ]);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace');
      if (!res.ok) return;
      const data = (await res.json()) as { files?: WorkspaceFileEntry[] };
      if (data.files) setWorkspaceFiles(data.files);
    } catch {
      // ignore transient poll error
    }
  }, []);

  const speakWithTts = useCallback(
    async (text: string) => {
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voiceName }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { audioBase64?: string };
        if (!data.audioBase64) return;
        if (ttsAudioRef.current) {
          ttsAudioRef.current.pause();
        }
        const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
        ttsAudioRef.current = audio;
        await audio.play();
      } catch {
        // autoplay or network fallback silently ignored
      }
    },
    [voiceName]
  );

  const voice = useJarvisVoice({
    activeHostId,
    activeAgentId,
    voiceName,
    onUserTranscript: useCallback(
      (text: string) => {
        appendMessage({ role: 'user', text, source: 'voice' });
      },
      [appendMessage]
    ),
    onAssistantTranscript: useCallback(
      (text: string) => {
        appendMessage({ role: 'assistant', text, source: 'voice' });
      },
      [appendMessage]
    ),
    onTaskDispatched: useCallback((task: BackgroundTask) => {
      setSelectedTaskId(task.id);
    }, []),
  });

  // Subscribe to Server-Sent Events for real-time background task logs & status updates
  useEffect(() => {
    const es = new EventSource('/api/tasks/stream');

    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as {
          type: string;
          task?: BackgroundTask;
          tasks?: BackgroundTask[];
          hosts?: HostTarget[];
          taskId?: string;
          line?: TaskLogLine;
        };

        if (payload.type === 'sync') {
          if (payload.tasks) setTasks(payload.tasks);
          if (payload.hosts) setHosts(payload.hosts);
        } else if (payload.type === 'hosts:updated' && payload.hosts) {
          setHosts(payload.hosts);
        } else if (payload.type === 'task:created' && payload.task) {
          const created = payload.task;
          setTasks((prev) => [
            created,
            ...prev.filter((t) => t.id !== created.id),
          ]);
          setSelectedTaskId(created.id);
        } else if (payload.type === 'task:log' && payload.taskId && payload.line) {
          const { taskId, line } = payload;
          setTasks((prev) =>
            prev.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    logs: t.logs.some((l) => l.id === line.id)
                      ? t.logs
                      : [...t.logs, line],
                  }
                : t
            )
          );
        } else if (
          (payload.type === 'task:updated' || payload.type === 'task:completed') &&
          payload.task
        ) {
          const updated = payload.task;
          setTasks((prev) =>
            prev.map((t) => (t.id === updated.id ? updated : t))
          );

          if (payload.type === 'task:completed') {
            void refreshWorkspace();
            const statusText =
              updated.status === 'completed'
                ? `Completed "${updated.title}" on ${updated.hostName}.${updated.summary ? ` ${updated.summary}` : ''}`
                : updated.status === 'cancelled'
                  ? `Cancelled "${updated.title}".`
                  : `Task "${updated.title}" failed on ${updated.hostName}.${updated.summary ? ` ${updated.summary}` : ''}`;

            appendMessage({
              role: 'system',
              text: statusText,
              source: 'task-event',
              linkedTaskId: updated.id,
            });
          }
        }
      } catch {
        // ignore parse issue
      }
    };

    return () => {
      es.close();
    };
  }, [appendMessage, refreshWorkspace]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const updateServerConfig = async (patch: {
    activeHostId?: string;
    activeAgentId?: AgentBackendId;
    safetyPolicy?: SafetyPolicy;
  }) => {
    try {
      await fetch('/api/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    } catch {
      // ignore
    }
  };

  const handleSelectHost = (id: string) => {
    setActiveHostId(id);
    void updateServerConfig({ activeHostId: id });
  };

  const handleSelectAgent = (id: AgentBackendId) => {
    setActiveAgentId(id);
    void updateServerConfig({ activeAgentId: id });
  };

  const handleTogglePolicy = (policy: SafetyPolicy) => {
    setSafetyPolicy(policy);
    void updateServerConfig({ safetyPolicy: policy });
  };

  const handleSendText = async (overrideText?: string) => {
    const text = (overrideText ?? inputText).trim();
    if (!text || sendingChat) return;

    setChatError(null);
    setInputText('');
    appendMessage({ role: 'user', text, source: 'text' });

    // If Live Voice WebSocket is currently active, route directly into the live session
    if (
      voice.state === 'listening' ||
      voice.state === 'speaking' ||
      voice.state === 'thinking'
    ) {
      const sent = voice.sendLiveText(text);
      if (sent) return;
    }

    setSendingChat(true);
    try {
      const history = messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-10)
        .map((m) => ({
          role: m.role as 'user' | 'assistant',
          text: m.text,
        }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history,
          hostId: activeHostId,
          agentId: activeAgentId,
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        dispatchedTasks?: BackgroundTask[];
        error?: string;
      };

      if (!res.ok) {
        setChatError(data.error || 'Jarvis could not process your request.');
        return;
      }

      const linkedTask = data.dispatchedTasks?.[0];
      if (linkedTask) {
        setSelectedTaskId(linkedTask.id);
      }

      if (data.reply) {
        appendMessage({
          role: 'assistant',
          text: data.reply,
          source: 'text',
          linkedTaskId: linkedTask?.id,
        });
        if (autoSpeakReplies) {
          void speakWithTts(data.reply);
        }
      }
    } catch {
      setChatError('Connection error while contacting Jarvis backend.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleCancelTask = async (taskId: string) => {
    try {
      await fetch(`/api/tasks/${encodeURIComponent(taskId)}/cancel`, {
        method: 'POST',
      });
    } catch {
      // ignore
    }
  };

  const handleTestHost = async (hostId: string) => {
    setTestingHostId(hostId);
    try {
      const res = await fetch('/api/hosts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostId }),
      });
      const data = (await res.json()) as { host?: HostTarget };
      if (data.host) {
        setHosts((prev) =>
          prev.map((h) => (h.id === data.host!.id ? data.host! : h))
        );
      }
    } finally {
      setTestingHostId(null);
    }
  };

  const handleDeleteHost = async (hostId: string) => {
    const res = await fetch(`/api/hosts/${encodeURIComponent(hostId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setHosts((prev) => prev.filter((h) => h.id !== hostId));
      if (activeHostId === hostId) {
        handleSelectHost('local-workstation');
      }
    }
  };

  const handleOpenWorkspaceFile = async (filePath: string) => {
    setLoadingFile(true);
    setOpenedFile(null);
    try {
      const res = await fetch(
        `/api/workspace?path=${encodeURIComponent(filePath)}`
      );
      if (!res.ok) {
        setLoadingFile(false);
        return;
      }
      const data = (await res.json()) as { file?: OpenedWorkspaceFile };
      if (data.file) {
        setOpenedFile(data.file);
      }
    } finally {
      setLoadingFile(false);
    }
  };

  const isVoiceRunning =
    voice.state === 'listening' ||
    voice.state === 'speaking' ||
    voice.state === 'thinking' ||
    voice.state === 'connecting';

  const handlePrimaryMicToggle = () => {
    if (isVoiceRunning) {
      voice.stopSession();
    } else {
      void voice.startSession();
    }
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#090B10] text-zinc-100 lg:overflow-hidden">
      {/* Top Bar Contract: Exact 3 zones separated by gap-8 on desktop */}
      <header className="h-14 px-4 md:px-5 border-b border-white/[0.08] bg-[#0D1017] flex items-center justify-between gap-4 md:gap-8 shrink-0">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => setNavTab('console')}
          className="font-display text-lg font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0 focus:outline-none focus-visible:underline"
        >
          Jarvis
        </button>

        {/* Zone 2: 4 concise single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6"
        >
          {(
            [
              { id: 'console', label: 'Console' },
              { id: 'hosts', label: 'SSH Targets' },
              { id: 'agents', label: 'Agents' },
              { id: 'workspace', label: 'Workspace' },
            ] as const
          ).map((item) => {
            const active = navTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setNavTab(item.id)}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-amber-500" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={handlePrimaryMicToggle}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isVoiceRunning
                ? 'bg-red-500/15 text-red-200 border border-red-500/40 hover:bg-red-500/25'
                : 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
            }`}
          >
            {isVoiceRunning ? (
              <>
                <MicOff className="w-3.5 h-3.5" />
                Stop Listening
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                Start Listening
              </>
            )}
          </button>
        </div>
      </header>

      {/* Mobile Primary Navigation (prevents header clipping on 390px viewports) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden px-3 py-1.5 border-b border-white/[0.08] bg-[#0D1017] grid grid-cols-4 gap-1 shrink-0"
      >
        {(
          [
            { id: 'console', label: 'Console' },
            { id: 'hosts', label: 'SSH' },
            { id: 'agents', label: 'Agents' },
            { id: 'workspace', label: 'Files' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setNavTab(item.id)}
            className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              navTab === item.id
                ? 'bg-[#1A202C] text-amber-400'
                : 'text-zinc-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Main Content Area */}
      {navTab === 'hosts' && (
        <main className="flex-1 overflow-y-auto">
          <SshTargetsView
            hosts={hosts}
            activeHostId={activeHostId}
            testingHostId={testingHostId}
            onSelectHost={handleSelectHost}
            onAddHost={() => {
              setEditingHost(null);
              setHostModalOpen(true);
            }}
            onEditHost={(host) => {
              setEditingHost(host);
              setHostModalOpen(true);
            }}
            onDeleteHost={handleDeleteHost}
            onTestHost={handleTestHost}
          />
        </main>
      )}

      {navTab === 'agents' && (
        <main className="flex-1 overflow-y-auto">
          <AgentsRegistryView
            agents={agents}
            activeAgentId={activeAgentId}
            onSelectAgent={handleSelectAgent}
          />
        </main>
      )}

      {navTab === 'workspace' && (
        <main className="flex-1 overflow-y-auto">
          <WorkspaceBrowserView
            files={workspaceFiles}
            onOpenFile={handleOpenWorkspaceFile}
            onRefresh={() => void refreshWorkspace()}
          />
        </main>
      )}

      {navTab === 'console' && (
        <>
          {/* Mobile Pane Switcher (compact single-row, well under 15% viewport height) */}
          <div className="lg:hidden px-4 py-2 border-b border-white/[0.08] bg-[#0D1017] grid grid-cols-3 gap-1 shrink-0">
            {(
              [
                { id: 'voice', label: 'Voice & Chat' },
                { id: 'tasks', label: `Tasks (${tasks.length})` },
                { id: 'targets', label: 'Targets' },
              ] as const
            ).map((pane) => (
              <button
                key={pane.id}
                type="button"
                onClick={() => setMobilePane(pane.id)}
                className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  mobilePane === pane.id
                    ? 'bg-[#1A202C] text-zinc-100'
                    : 'text-zinc-400'
                }`}
              >
                {pane.label}
              </button>
            ))}
          </div>

          <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[268px_minmax(0,1fr)_390px] xl:grid-cols-[280px_minmax(0,1fr)_430px]">
            {/* LEFT RAIL: Targets, Coding Agents, Safety Policy & Workspace Files */}
            <aside
              aria-label="Execution targets and coding agent backends"
              className={`${
                mobilePane === 'targets' ? 'flex' : 'hidden'
              } lg:flex flex-col min-h-0 overflow-y-auto bg-[#11151D] border-r border-white/[0.08] divide-y divide-white/[0.08]`}
            >
              {/* Execution Targets */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xs font-semibold text-zinc-300">
                    Execution Target
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingHost(null);
                      setHostModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add SSH
                  </button>
                </div>

                <div className="space-y-1">
                  {hosts.map((host) => {
                    const selected = host.id === activeHostId;
                    return (
                      <button
                        key={host.id}
                        type="button"
                        aria-label={`Select target ${host.name}`}
                        onClick={() => handleSelectHost(host.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-2.5 ${
                          selected
                            ? 'bg-white/[0.07] text-zinc-100'
                            : 'text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200'
                        }`}
                      >
                        {host.kind === 'local' ? (
                          <Laptop
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              selected ? 'text-amber-400' : 'text-zinc-500'
                            }`}
                          />
                        ) : (
                          <Server
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              selected ? 'text-amber-400' : 'text-zinc-500'
                            }`}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">
                            {host.name}
                          </p>
                          <p className="font-mono text-[11px] text-zinc-500 truncate">
                            {host.kind === 'local'
                              ? 'Local workspace'
                              : `${host.username}@${host.hostname}`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Open-Source Coding Agent Backend Selector */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xs font-semibold text-zinc-300">
                    Coding Agent Backend
                  </h2>
                  <button
                    type="button"
                    onClick={() => setNavTab('agents')}
                    className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
                  >
                    Details
                  </button>
                </div>

                <div className="space-y-1">
                  {agents.map((agent) => {
                    const selected = agent.id === activeAgentId;
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => handleSelectAgent(agent.id)}
                        className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-white/[0.07] text-zinc-100'
                            : 'text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Cpu
                            className={`w-3.5 h-3.5 shrink-0 ${
                              selected ? 'text-amber-400' : 'text-zinc-500'
                            }`}
                          />
                          <span className="text-xs font-medium truncate">
                            {agent.name}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                          {agent.id === 'builtin-agent'
                            ? 'Built-in'
                            : agent.installedLocally
                              ? 'Local'
                              : 'SSH'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Execution Safety Policy */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Shield className="w-3.5 h-3.5 text-zinc-400" />
                  <h2 className="font-display text-xs font-semibold text-zinc-300">
                    Execution Guardrails
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#090B10] border border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => handleTogglePolicy('safe-coding')}
                    className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      safetyPolicy === 'safe-coding'
                        ? 'bg-[#1A202C] text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Safe Coding
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePolicy('full-execution')}
                    className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      safetyPolicy === 'full-execution'
                        ? 'bg-[#1A202C] text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Full SSH
                  </button>
                </div>
              </div>

              {/* Local Workspace Quick Files */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xs font-semibold text-zinc-300">
                    Workspace Files
                  </h2>
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                    {workspaceFiles.length}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {workspaceFiles.slice(0, 8).map((file) => (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => void handleOpenWorkspaceFile(file.path)}
                      className="w-full text-left px-2.5 py-1.5 rounded-md text-xs font-mono text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] transition-colors flex items-center gap-2 truncate"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="truncate">{file.path}</span>
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            {/* CENTER STAGE: Always-On Voice Core & Live Conversation */}
            <section
              aria-label="Voice core and conversation"
              className={`${
                mobilePane === 'voice' ? 'flex' : 'hidden'
              } lg:flex flex-col min-h-0 bg-[#090B10]`}
            >
              {/* Acoustic Voice Core Header */}
              <div className="px-6 py-5 border-b border-white/[0.08] bg-[#0C0F16] flex flex-col sm:flex-row items-center gap-6 shrink-0">
                <VoiceAcousticRing
                  state={voice.state}
                  getAudioLevel={voice.getAudioLevel}
                  runningTaskCount={runningTaskCount}
                />

                <div className="flex-1 min-w-0 text-center sm:text-left space-y-3">
                  <div>
                    <h1 className="font-display text-xl font-semibold text-zinc-100 text-balance">
                      Always-On Voice Command &amp; Background Agent
                    </h1>
                    <p className="text-xs text-zinc-400 mt-1 font-mono truncate">
                      Target: {activeHost?.name} · Agent: {activeAgent?.name}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                    {isVoiceRunning && (
                      <button
                        type="button"
                        onClick={() => voice.setMuted(!voice.muted)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                      >
                        {voice.muted ? (
                          <>
                            <MicOff className="w-3.5 h-3.5 text-red-400" />
                            Mic Muted
                          </>
                        ) : (
                          <>
                            <Mic className="w-3.5 h-3.5 text-amber-400" />
                            Mute Mic
                          </>
                        )}
                      </button>
                    )}

                    <label className="inline-flex items-center gap-2 text-xs text-zinc-400">
                      <span>Voice</span>
                      <select
                        aria-label="Select Jarvis voice"
                        value={voiceName}
                        onChange={(e) => setVoiceName(e.target.value)}
                        className="rounded-lg border border-white/10 bg-[#11151D] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500/70 focus:outline-none"
                      >
                        {VOICE_PRESETS.map((preset) => (
                          <option key={preset} value={preset}>
                            {preset}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => setAutoSpeakReplies((v) => !v)}
                      aria-pressed={autoSpeakReplies}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        autoSpeakReplies
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                          : 'border-white/10 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {autoSpeakReplies ? (
                        <Volume2 className="w-3.5 h-3.5" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5" />
                      )}
                      Speak Text Replies
                    </button>
                  </div>

                  {voice.errorMessage && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 flex items-center justify-between gap-2"
                    >
                      <span>{voice.errorMessage}</span>
                      <button
                        type="button"
                        onClick={voice.clearError}
                        className="text-red-300 hover:text-red-100 text-xs underline shrink-0"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Conversation Transcript */}
              <div
                className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5"
                data-testid="conversation-feed"
              >
                {messages.map((msg) => {
                  if (msg.role === 'system') {
                    return (
                      <div
                        key={msg.id}
                        className="flex items-start justify-between gap-3 py-2.5 px-3.5 rounded-lg border border-white/[0.08] bg-[#11151D] text-xs text-zinc-300"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Terminal className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                          <span className="leading-relaxed">{msg.text}</span>
                        </div>
                        {msg.linkedTaskId && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTaskId(msg.linkedTaskId!);
                              setMobilePane('tasks');
                            }}
                            className="font-mono text-[11px] text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0"
                          >
                            View logs
                          </button>
                        )}
                      </div>
                    );
                  }

                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1 text-[11px] text-zinc-500">
                        <span className="font-medium text-zinc-400">
                          {isUser ? 'You' : 'Jarvis'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{msg.source === 'voice' ? 'Voice' : 'Text'}</span>
                      </div>

                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                          isUser
                            ? 'bg-[#1A202C] text-zinc-100 border border-white/[0.08]'
                            : 'bg-[#11151D] text-zinc-200 border border-white/[0.06]'
                        }`}
                      >
                        <div className="prose prose-invert prose-sm max-w-none prose-p:my-1 prose-code:text-amber-300 prose-pre:bg-[#090B10]">
                          <Markdown>{msg.text}</Markdown>
                        </div>

                        {msg.linkedTaskId && (
                          <div className="mt-2.5 pt-2 border-t border-white/[0.08] flex items-center justify-between gap-3 text-xs">
                            <span className="font-mono text-zinc-400">
                              Background task {msg.linkedTaskId}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTaskId(msg.linkedTaskId!);
                                setMobilePane('tasks');
                              }}
                              className="text-amber-400 hover:text-amber-300 font-medium whitespace-nowrap shrink-0"
                            >
                              Inspect Terminal
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {sendingChat && (
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                    <span>Jarvis is responding...</span>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Starter Prompts + Command Composer */}
              <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0C0F16] space-y-3 shrink-0">
                {messages.length <= 2 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {QUICK_STARTERS.map((starter) => (
                      <button
                        key={starter.label}
                        type="button"
                        onClick={() => void handleSendText(starter.prompt)}
                        disabled={sendingChat}
                        className="px-3 py-1.5 rounded-lg border border-white/10 bg-[#11151D] text-xs text-zinc-300 hover:border-amber-500/40 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
                      >
                        {starter.label}
                      </button>
                    ))}
                  </div>
                )}

                {chatError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                  >
                    {chatError}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendText();
                  }}
                  className="flex items-center gap-2.5"
                >
                  <label htmlFor="jarvis-command-input" className="sr-only">
                    Speak or type an instruction for Jarvis
                  </label>
                  <input
                    id="jarvis-command-input"
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={`Instruct Jarvis on ${activeHost?.name} via ${activeAgent?.name}, or just converse...`}
                    className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#11151D] px-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingChat || !inputText.trim()}
                    aria-label="Send instruction to Jarvis"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 text-zinc-950 text-sm font-semibold hover:bg-amber-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowUp className="w-4 h-4" />
                    Send
                  </button>
                </form>
              </div>
            </section>

            {/* RIGHT RAIL: Background Tasks & Streaming Terminal */}
            <div
              className={`${
                mobilePane === 'tasks' ? 'flex' : 'hidden'
              } lg:flex flex-col min-h-0`}
            >
              <BackgroundTasksPanel
                tasks={tasks}
                selectedTaskId={selectedTaskId}
                onSelectTask={setSelectedTaskId}
                onCancelTask={(id) => void handleCancelTask(id)}
                onOpenArtifact={(filePath) =>
                  void handleOpenWorkspaceFile(filePath)
                }
                onDispatchDirectTask={async (instruction) => {
                  try {
                    const res = await fetch('/api/tasks', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        instruction,
                        hostId: activeHostId,
                        agentId: activeAgentId,
                      }),
                    });
                    const data = (await res.json()) as {
                      task?: BackgroundTask;
                      error?: string;
                    };
                    if (!res.ok) {
                      return data.error || 'Could not dispatch task.';
                    }
                    if (data.task) {
                      setSelectedTaskId(data.task.id);
                    }
                    return null;
                  } catch {
                    return 'Network error while dispatching task.';
                  }
                }}
              />
            </div>
          </main>
        </>
      )}

      {/* Modals & Drawers */}
      {hostModalOpen && (
        <SshHostModal
          key={editingHost?.id ?? 'new-ssh-host'}
          open={hostModalOpen}
          editingHost={editingHost}
          onClose={() => setHostModalOpen(false)}
          onSaved={(saved) => {
            setHosts((prev) => {
              const exists = prev.some((h) => h.id === saved.id);
              return exists
                ? prev.map((h) => (h.id === saved.id ? saved : h))
                : [...prev, saved];
            });
            handleSelectHost(saved.id);
          }}
        />
      )}

      <WorkspaceDrawer
        file={openedFile}
        loading={loadingFile}
        onClose={() => {
          setOpenedFile(null);
          setLoadingFile(false);
        }}
      />
    </div>
  );
}
