export type AgentBackendId =
  | 'builtin-agent'
  | 'opencode'
  | 'aider'
  | 'gemini-cli'
  | 'codex-cli'
  | 'claude-code';

export type HostKind = 'local' | 'ssh';

export type SshAuthMethod =
  | 'key-file'
  | 'ephemeral-key'
  | 'ephemeral-password'
  | 'ssh-agent';

export type SafetyPolicy = 'safe-coding' | 'full-execution';

export type TaskStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AgentBackendInfo {
  id: AgentBackendId;
  name: string;
  binary: string;
  tagline: string;
  description: string;
  installHint: string;
  supportsLocal: boolean;
  supportsSsh: boolean;
  installedLocally?: boolean;
}

export interface HostTarget {
  id: string;
  name: string;
  kind: HostKind;
  hostname: string;
  port: number;
  username: string;
  workingDir: string;
  authMethod: SshAuthMethod;
  keyPath?: string;
  hasEphemeralSecret?: boolean;
  notes?: string;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastTestMessage?: string;
}

export interface HostSecretInput {
  privateKey?: string;
  passphrase?: string;
  password?: string;
}

export interface TaskLogLine {
  id: string;
  timestamp: string;
  stream: 'stdout' | 'stderr' | 'system' | 'agent';
  text: string;
}

export interface TaskArtifact {
  path: string;
  action: 'created' | 'modified' | 'deleted' | 'read';
  bytes?: number;
}

export interface BackgroundTask {
  id: string;
  title: string;
  instruction: string;
  hostId: string;
  hostName: string;
  hostKind: HostKind;
  agentId: AgentBackendId;
  agentName: string;
  workingDir: string;
  status: TaskStatus;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  exitCode?: number | null;
  summary?: string;
  commandPreview: string;
  logs: TaskLogLine[];
  artifacts: TaskArtifact[];
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  source: 'voice' | 'text' | 'task-event';
  linkedTaskId?: string;
}

export interface WorkspaceFileEntry {
  path: string;
  size: number;
  updatedAt: string;
  language: string;
}
