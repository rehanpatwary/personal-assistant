import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type {
  AgentBackendId,
  BackgroundTask,
  HostSecretInput,
  HostTarget,
  SafetyPolicy,
  TaskArtifact,
  TaskLogLine,
  TaskStatus,
} from './types.ts';
import { getWorkspaceRoot } from './workspace.ts';

export type TaskStoreEvent =
  | { type: 'task:created'; task: BackgroundTask }
  | { type: 'task:log'; taskId: string; line: TaskLogLine }
  | { type: 'task:updated'; task: BackgroundTask }
  | { type: 'task:completed'; task: BackgroundTask }
  | { type: 'hosts:updated'; hosts: HostTarget[] };

class JarvisStore {
  public readonly events = new EventEmitter();
  private hosts = new Map<string, HostTarget>();
  private ephemeralSecrets = new Map<string, HostSecretInput>();
  private tasks = new Map<string, BackgroundTask>();
  private abortControllers = new Map<string, AbortController>();
  public safetyPolicy: SafetyPolicy = 'safe-coding';
  public activeHostId = 'local-workstation';
  public activeAgentId: AgentBackendId = 'builtin-agent';

  constructor() {
    this.events.setMaxListeners(100);
    this.seedDefaults();
  }

  private seedDefaults() {
    const localHost: HostTarget = {
      id: 'local-workstation',
      name: 'Local Workstation',
      kind: 'local',
      hostname: 'localhost',
      port: 0,
      username: process.env.USER || 'developer',
      workingDir: getWorkspaceRoot(),
      authMethod: 'ssh-agent',
      notes: 'Confined local workspace managed directly by Jarvis.',
      lastTestOk: true,
      lastTestMessage: 'Local workspace active and writable',
    };
    this.hosts.set(localHost.id, localHost);
  }

  public listHosts(): HostTarget[] {
    return Array.from(this.hosts.values()).map((host) => ({
      ...host,
      hasEphemeralSecret: this.ephemeralSecrets.has(host.id),
    }));
  }

  public getHost(id: string): HostTarget | undefined {
    const host = this.hosts.get(id);
    if (!host) return undefined;
    return {
      ...host,
      hasEphemeralSecret: this.ephemeralSecrets.has(host.id),
    };
  }

  public getHostSecret(id: string): HostSecretInput | undefined {
    return this.ephemeralSecrets.get(id);
  }

  public upsertHost(
    input: Omit<HostTarget, 'id' | 'hasEphemeralSecret'> & { id?: string },
    secret?: HostSecretInput
  ): HostTarget {
    const id =
      input.id?.trim() ||
      `ssh-${crypto.randomBytes(4).toString('hex')}`;
    const existing = this.hosts.get(id);
    const next: HostTarget = {
      ...existing,
      ...input,
      id,
    };
    this.hosts.set(id, next);

    if (secret && (secret.password || secret.privateKey || secret.passphrase)) {
      this.ephemeralSecrets.set(id, {
        password: secret.password || undefined,
        privateKey: secret.privateKey || undefined,
        passphrase: secret.passphrase || undefined,
      });
    } else if (
      next.authMethod === 'key-file' ||
      next.authMethod === 'ssh-agent'
    ) {
      this.ephemeralSecrets.delete(id);
    }

    this.events.emit('update', {
      type: 'hosts:updated',
      hosts: this.listHosts(),
    } satisfies TaskStoreEvent);

    return this.getHost(id)!;
  }

  public updateHostTestResult(
    id: string,
    ok: boolean,
    message: string
  ): HostTarget | undefined {
    const existing = this.hosts.get(id);
    if (!existing) return undefined;
    const updated: HostTarget = {
      ...existing,
      lastTestedAt: new Date().toISOString(),
      lastTestOk: ok,
      lastTestMessage: message,
    };
    this.hosts.set(id, updated);
    this.events.emit('update', {
      type: 'hosts:updated',
      hosts: this.listHosts(),
    } satisfies TaskStoreEvent);
    return this.getHost(id);
  }

  public deleteHost(id: string): boolean {
    if (id === 'local-workstation') return false;
    const deleted = this.hosts.delete(id);
    this.ephemeralSecrets.delete(id);
    if (this.activeHostId === id) {
      this.activeHostId = 'local-workstation';
    }
    if (deleted) {
      this.events.emit('update', {
        type: 'hosts:updated',
        hosts: this.listHosts(),
      } satisfies TaskStoreEvent);
    }
    return deleted;
  }

  public listTasks(): BackgroundTask[] {
    return Array.from(this.tasks.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public getTask(id: string): BackgroundTask | undefined {
    return this.tasks.get(id);
  }

  public createTask(
    task: Omit<BackgroundTask, 'id' | 'createdAt' | 'logs' | 'artifacts'>,
    controller: AbortController
  ): BackgroundTask {
    const id = `task-${crypto.randomBytes(3).toString('hex')}`;
    const full: BackgroundTask = {
      ...task,
      id,
      createdAt: new Date().toISOString(),
      logs: [],
      artifacts: [],
    };
    this.tasks.set(id, full);
    this.abortControllers.set(id, controller);
    this.events.emit('update', {
      type: 'task:created',
      task: full,
    } satisfies TaskStoreEvent);
    return full;
  }

  public appendLog(
    taskId: string,
    stream: TaskLogLine['stream'],
    text: string
  ): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    const line: TaskLogLine = {
      id: `log-${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
      stream,
      text,
    };
    task.logs.push(line);
    if (task.logs.length > 400) {
      task.logs.splice(0, task.logs.length - 400);
    }
    this.events.emit('update', {
      type: 'task:log',
      taskId,
      line,
    } satisfies TaskStoreEvent);
  }

  public recordArtifact(taskId: string, artifact: TaskArtifact): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    const existingIdx = task.artifacts.findIndex(
      (a) => a.path === artifact.path && a.action === artifact.action
    );
    if (existingIdx >= 0) {
      task.artifacts[existingIdx] = artifact;
    } else {
      task.artifacts.push(artifact);
    }
    this.events.emit('update', {
      type: 'task:updated',
      task,
    } satisfies TaskStoreEvent);
  }

  public setTaskStatus(
    taskId: string,
    status: TaskStatus,
    extra?: { exitCode?: number | null; summary?: string }
  ): BackgroundTask | undefined {
    const task = this.tasks.get(taskId);
    if (!task) return undefined;
    task.status = status;
    if (status === 'running' && !task.startedAt) {
      task.startedAt = new Date().toISOString();
    }
    if (status === 'completed' || status === 'failed' || status === 'cancelled') {
      task.finishedAt = new Date().toISOString();
      this.abortControllers.delete(taskId);
    }
    if (extra?.exitCode !== undefined) {
      task.exitCode = extra.exitCode;
    }
    if (extra?.summary !== undefined) {
      task.summary = extra.summary;
    }

    this.events.emit('update', {
      type:
        status === 'completed' || status === 'failed' || status === 'cancelled'
          ? 'task:completed'
          : 'task:updated',
      task,
    } satisfies TaskStoreEvent);

    return task;
  }

  public cancelTask(taskId: string): BackgroundTask | undefined {
    const controller = this.abortControllers.get(taskId);
    if (controller) {
      controller.abort();
    }
    const task = this.tasks.get(taskId);
    if (!task) return undefined;
    if (task.status === 'running' || task.status === 'queued') {
      this.appendLog(taskId, 'system', 'Task cancelled by user.');
      return this.setTaskStatus(taskId, 'cancelled', {
        exitCode: 130,
        summary: 'Cancelled before completion.',
      });
    }
    return task;
  }
}

declare global {
  var __jarvisStore: JarvisStore | undefined;
}

export const taskStore: JarvisStore =
  globalThis.__jarvisStore ?? (globalThis.__jarvisStore = new JarvisStore());
