'use client';

import { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { HostTarget, SshAuthMethod } from '@/lib/types';

interface SshHostModalProps {
  open: boolean;
  editingHost: HostTarget | null;
  onClose: () => void;
  onSaved: (host: HostTarget) => void;
}

export function SshHostModal({
  open,
  editingHost,
  onClose,
  onSaved,
}: SshHostModalProps) {
  const [name, setName] = useState(editingHost?.name ?? '');
  const [hostname, setHostname] = useState(editingHost?.hostname ?? '');
  const [port, setPort] = useState(String(editingHost?.port ?? 22));
  const [username, setUsername] = useState(editingHost?.username ?? '');
  const [workingDir, setWorkingDir] = useState(
    editingHost?.workingDir ?? '~/projects'
  );
  const [authMethod, setAuthMethod] = useState<SshAuthMethod>(
    editingHost?.authMethod ?? 'key-file'
  );
  const [keyPath, setKeyPath] = useState(
    editingHost?.keyPath ?? '~/.ssh/id_ed25519'
  );
  const [privateKey, setPrivateKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [password, setPassword] = useState('');
  const [notes, setNotes] = useState(editingHost?.notes ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);
    setSubmitting(true);

    try {
      const secret =
        authMethod === 'ephemeral-key'
          ? { privateKey, passphrase: passphrase || undefined }
          : authMethod === 'ephemeral-password'
            ? { password }
            : authMethod === 'key-file' && passphrase
              ? { passphrase }
              : undefined;

      const res = await fetch('/api/hosts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingHost?.id,
          name,
          hostname,
          port: Number(port),
          username,
          workingDir,
          authMethod,
          keyPath: authMethod === 'key-file' ? keyPath : undefined,
          notes,
          secret,
        }),
      });

      const data = (await res.json()) as {
        host?: HostTarget;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok) {
        setFieldErrors(data.fieldErrors || {});
        setFormError(data.error || 'Could not save SSH target.');
        return;
      }

      if (data.host) {
        onSaved(data.host);
        onClose();
      }
    } catch {
      setFormError('Network error while saving SSH target.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ssh-host-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-white/10 bg-[#11151D] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2
              id="ssh-host-modal-title"
              className="font-display text-base font-semibold text-zinc-100"
            >
              {editingHost ? `Edit ${editingHost.name}` : 'Add Remote SSH Target'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Connect Jarvis to a remote Linux or macOS host to run open-source coding agents over SSH.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SSH target dialog"
            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ssh-name"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Target Name
              </label>
              <input
                id="ssh-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Production API Box"
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs text-red-400">{fieldErrors.name}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="ssh-username"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                SSH Username
              </label>
              <input
                id="ssh-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ubuntu"
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
              />
              {fieldErrors.username && (
                <p className="mt-1 text-xs text-red-400">{fieldErrors.username}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="ssh-hostname"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Hostname or IP
              </label>
              <input
                id="ssh-hostname"
                type="text"
                value={hostname}
                onChange={(e) => setHostname(e.target.value)}
                placeholder="10.0.14.22 or dev.example.com"
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
              />
              {fieldErrors.hostname && (
                <p className="mt-1 text-xs text-red-400">{fieldErrors.hostname}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="ssh-port"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Port
              </label>
              <input
                id="ssh-port"
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                min={1}
                max={65535}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-sm tabular-nums text-zinc-100 focus:border-amber-500/70 focus:outline-none"
              />
              {fieldErrors.port && (
                <p className="mt-1 text-xs text-red-400">{fieldErrors.port}</p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="ssh-workdir"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Remote Working Directory
            </label>
            <input
              id="ssh-workdir"
              type="text"
              value={workingDir}
              onChange={(e) => setWorkingDir(e.target.value)}
              placeholder="/srv/app or ~/repos/backend"
              className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
            />
            {fieldErrors.workingDir && (
              <p className="mt-1 text-xs text-red-400">{fieldErrors.workingDir}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="ssh-auth-method"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Authentication Method
            </label>
            <select
              id="ssh-auth-method"
              value={authMethod}
              onChange={(e) => setAuthMethod(e.target.value as SshAuthMethod)}
              className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-zinc-100 focus:border-amber-500/70 focus:outline-none"
            >
              <option value="key-file">Server Key File (~/.ssh/id_ed25519)</option>
              <option value="ephemeral-key">Session Private Key (Memory Only)</option>
              <option value="ephemeral-password">Session Password (Memory Only)</option>
              <option value="ssh-agent">Server SSH Agent (SSH_AUTH_SOCK)</option>
            </select>
          </div>

          {authMethod === 'key-file' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="ssh-key-path"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Key File Path on Server
                </label>
                <input
                  id="ssh-key-path"
                  type="text"
                  value={keyPath}
                  onChange={(e) => setKeyPath(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500/70 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="ssh-passphrase"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Key Passphrase (Optional)
                </label>
                <input
                  id="ssh-passphrase"
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
                />
              </div>
            </div>
          )}

          {authMethod === 'ephemeral-key' && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="ssh-private-key"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  PEM / OpenSSH Private Key
                </label>
                <textarea
                  id="ssh-private-key"
                  rows={4}
                  value={privateKey}
                  onChange={(e) => setPrivateKey(e.target.value)}
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="ssh-key-passphrase"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Passphrase (Optional)
                </label>
                <input
                  id="ssh-key-passphrase"
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-zinc-100 focus:border-amber-500/70 focus:outline-none"
                />
              </div>
            </div>
          )}

          {authMethod === 'ephemeral-password' && (
            <div>
              <label
                htmlFor="ssh-password"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                SSH Password
              </label>
              <input
                id="ssh-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-zinc-100 focus:border-amber-500/70 focus:outline-none"
              />
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-[#0B0E14] px-3.5 py-2.5 text-xs text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Session credentials are held only in server process memory, never written to disk, and never returned in API responses or logs.
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-zinc-300 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {submitting ? 'Saving...' : editingHost ? 'Save Changes' : 'Save SSH Target'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
