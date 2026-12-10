import path from 'node:path';
import type {
  AgentBackendId,
  AgentBackendInfo,
  HostKind,
  SafetyPolicy,
  SshAuthMethod,
} from './types.ts';

export const AGENT_BACKENDS: readonly AgentBackendInfo[] = [
  {
    id: 'builtin-agent',
    name: 'Jarvis Agent',
    binary: 'builtin',
    tagline: 'Built-in multi-step coding loop',
    description:
      'Executes real multi-step file inspection, code generation, refactoring, and verification inside the workspace with zero external CLI setup.',
    installHint: 'Bundled with Jarvis (always ready)',
    supportsLocal: true,
    supportsSsh: false,
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    binary: 'opencode',
    tagline: 'Open-source terminal coding agent',
    description:
      'Runs non-interactive coding tasks via OpenCode CLI on your local machine or remote SSH server.',
    installHint: 'npm install -g opencode-ai',
    supportsLocal: true,
    supportsSsh: true,
  },
  {
    id: 'aider',
    name: 'Aider',
    binary: 'aider',
    tagline: 'Git-native open-source pair programmer',
    description:
      'Edits codebases with automatic Git commit awareness via Aider headless mode (--yes --message).',
    installHint: 'pip install aider-chat',
    supportsLocal: true,
    supportsSsh: true,
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    binary: 'gemini',
    tagline: 'Open-source Gemini terminal agent',
    description:
      'Dispatches non-interactive prompts to the open-source Gemini CLI agent locally or over SSH.',
    installHint: 'npm install -g @google/gemini-cli',
    supportsLocal: true,
    supportsSsh: true,
  },
  {
    id: 'codex-cli',
    name: 'Codex CLI',
    binary: 'codex',
    tagline: 'Open-source lightweight coding agent',
    description:
      'Executes non-interactive coding plans via codex exec on local repositories or remote build servers.',
    installHint: 'npm install -g @openai/codex',
    supportsLocal: true,
    supportsSsh: true,
  },
  {
    id: 'claude-code',
    name: 'Claude Code CLI',
    binary: 'claude',
    tagline: 'Headless terminal coding agent',
    description:
      'Runs print-mode autonomous coding tasks via claude -p on local or SSH hosts.',
    installHint: 'npm install -g @anthropic-ai/claude-code',
    supportsLocal: true,
    supportsSsh: true,
  },
];

export function getAgentBackend(id: string): AgentBackendInfo | undefined {
  return AGENT_BACKENDS.find((agent) => agent.id === id);
}

/**
 * Safely quotes a string for POSIX shells using single quotes.
 */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export interface AgentInvocation {
  binary: string;
  args: string[];
  remoteCommand: string;
  displayCommand: string;
}

/**
 * Builds structured non-shell arguments (for local spawn with shell: false)
 * and a safely single-quoted remote SSH command for the selected open-source coding agent.
 */
export function buildAgentInvocation(
  agentId: AgentBackendId,
  instruction: string,
  workingDir: string
): AgentInvocation {
  const cleanInstruction = instruction.trim();
  const cleanDir = workingDir.trim() || '.';

  let binary = 'builtin';
  let args: string[] = [];

  switch (agentId) {
    case 'opencode':
      binary = 'opencode';
      args = ['run', cleanInstruction];
      break;
    case 'aider':
      binary = 'aider';
      args = ['--yes', '--no-auto-commits', '--message', cleanInstruction];
      break;
    case 'gemini-cli':
      binary = 'gemini';
      args = ['-p', cleanInstruction];
      break;
    case 'codex-cli':
      binary = 'codex';
      args = ['exec', cleanInstruction];
      break;
    case 'claude-code':
      binary = 'claude';
      args = ['-p', cleanInstruction];
      break;
    case 'builtin-agent':
    default:
      binary = 'builtin';
      args = ['--task', cleanInstruction];
      break;
  }

  const quotedArgs = args.map(shellQuote).join(' ');
  const remoteCommand =
    binary === 'builtin'
      ? ''
      : `cd ${shellQuote(cleanDir)} && ${binary} ${quotedArgs}`;

  const shortInstruction =
    cleanInstruction.length > 72
      ? `${cleanInstruction.slice(0, 69)}...`
      : cleanInstruction;

  const displayCommand =
    binary === 'builtin'
      ? `jarvis-agent --cwd ${cleanDir} "${shortInstruction}"`
      : `${binary} ${args
          .map((arg) => (arg === cleanInstruction ? `"${shortInstruction}"` : arg))
          .join(' ')}`;

  return {
    binary,
    args,
    remoteCommand,
    displayCommand,
  };
}

export interface SafetyCheckResult {
  allowed: boolean;
  reason?: string;
  matchedRule?: string;
}

const ALWAYS_BLOCKED_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: 'Root filesystem wipe',
    regex: /\brm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\s+(?:\/|\*|\/\*|~\/\*)(?=\s|$|[;&|])/i,
  },
  {
    name: 'Fork bomb',
    regex: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  },
  {
    name: 'Raw disk format or wipe',
    regex: /\b(mkfs(\.[a-z0-9]+)?|wipefs|shred)\s+\/dev\//i,
  },
  {
    name: 'Raw block device overwrite',
    regex: /\bdd\b[^;\n]*\bof=\/dev\/(sd|nvme|hd|vd|disk)/i,
  },
  {
    name: 'System credential exfiltration',
    regex: /\b(cat|curl|wget|nc)\b[^;\n]*\/etc\/shadow\b/i,
  },
  {
    name: 'Cloud metadata service access',
    regex: /169\.254\.169\.254|metadata\.google\.internal/i,
  },
];

const SAFE_POLICY_EXTRA_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: 'System power control',
    regex: /\b(shutdown|reboot|poweroff|halt|init\s+0)\b/i,
  },
  {
    name: 'Remote pipe-to-shell execution',
    regex: /\b(curl|wget)\b[^|\n]*\|\s*(ba)?sh\b/i,
  },
];

export function evaluateCommandSafety(
  instruction: string,
  policy: SafetyPolicy
): SafetyCheckResult {
  const normalized = instruction.trim();
  if (!normalized) {
    return {
      allowed: false,
      reason: 'Task instruction cannot be empty.',
      matchedRule: 'Empty instruction',
    };
  }

  for (const rule of ALWAYS_BLOCKED_PATTERNS) {
    if (rule.regex.test(normalized)) {
      return {
        allowed: false,
        reason: `Blocked by safety policy (${rule.name}).`,
        matchedRule: rule.name,
      };
    }
  }

  if (policy === 'safe-coding') {
    for (const rule of SAFE_POLICY_EXTRA_PATTERNS) {
      if (rule.regex.test(normalized)) {
        return {
          allowed: false,
          reason: `Blocked in Safe Coding mode (${rule.name}). Switch to Full Execution policy only if you intentionally trust this action.`,
          matchedRule: rule.name,
        };
      }
    }
  }

  return { allowed: true };
}

export interface HostValidationInput {
  name: string;
  kind: HostKind;
  hostname: string;
  port: number;
  username: string;
  workingDir: string;
  authMethod: SshAuthMethod;
  keyPath?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

const HOSTNAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;
const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata',
]);

export function validateHostInput(input: HostValidationInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.name || input.name.trim().length < 2) {
    errors.name = 'Provide a descriptive target name (at least 2 characters).';
  }

  if (input.kind === 'ssh') {
    const host = (input.hostname || '').trim().toLowerCase();
    if (!host) {
      errors.hostname = 'Hostname or IP address is required for SSH targets.';
    } else if (BLOCKED_METADATA_HOSTS.has(host)) {
      errors.hostname = 'Cloud metadata endpoints cannot be added as SSH targets.';
    } else if (!HOSTNAME_REGEX.test(host)) {
      errors.hostname = 'Hostname contains invalid characters.';
    }

    if (
      typeof input.port !== 'number' ||
      !Number.isInteger(input.port) ||
      input.port < 1 ||
      input.port > 65535
    ) {
      errors.port = 'SSH port must be a whole number between 1 and 65535.';
    }

    const user = (input.username || '').trim();
    if (!user) {
      errors.username = 'SSH username is required.';
    } else if (!USERNAME_REGEX.test(user)) {
      errors.username = 'Username may only contain letters, numbers, dots, underscores, or hyphens.';
    }
  }

  const dir = (input.workingDir || '').trim();
  if (!dir) {
    errors.workingDir = 'Working directory is required.';
  } else if (/[\0\r\n;|&$`]/.test(dir)) {
    errors.workingDir = 'Working directory contains unsafe shell characters.';
  }

  if (input.kind === 'ssh' && input.authMethod === 'key-file' && input.keyPath) {
    if (/[\0\r\n;|&$`]/.test(input.keyPath)) {
      errors.keyPath = 'Key path contains invalid characters.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Resolves a relative path strictly inside baseDir, blocking path traversal escapes.
 */
export function resolveConfinedPath(baseDir: string, targetPath: string): string {
  const normalizedBase = path.resolve(baseDir);
  const cleanedTarget = targetPath.replace(/^\/+/, '').trim();
  if (!cleanedTarget || cleanedTarget.includes('\0')) {
    throw new Error('Invalid workspace file path.');
  }
  const resolved = path.resolve(normalizedBase, cleanedTarget);
  if (
    resolved !== normalizedBase &&
    !resolved.startsWith(normalizedBase + path.sep)
  ) {
    throw new Error('Path traversal outside workspace root is not allowed.');
  }
  return resolved;
}

export interface WakeWordParseResult {
  triggered: boolean;
  command: string;
}

/**
 * Extracts spoken command after a wake word (e.g. "Hey Jarvis, run tests")
 * when wake-word gating is enabled.
 */
export function parseWakeWord(
  transcript: string,
  wakeWord: string,
  requireWakeWord: boolean
): WakeWordParseResult {
  const cleaned = transcript.trim();
  if (!cleaned) {
    return { triggered: false, command: '' };
  }
  if (!requireWakeWord) {
    return { triggered: true, command: cleaned };
  }

  const escapedWake = wakeWord
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escapedWake) {
    return { triggered: true, command: cleaned };
  }

  const pattern = new RegExp(`(?:hey\\s+|ok\\s+|okay\\s+)?${escapedWake}[,:.!?\\s]*(.*)$`, 'i');
  const match = cleaned.match(pattern);
  if (!match) {
    return { triggered: false, command: '' };
  }

  const remainder = (match[1] || '').trim();
  return {
    triggered: true,
    command: remainder || cleaned,
  };
}

export function deriveTaskTitle(instruction: string): string {
  const singleLine = instruction.replace(/\s+/g, ' ').trim();
  if (!singleLine) return 'Untitled Task';
  if (singleLine.length <= 58) return singleLine;
  return `${singleLine.slice(0, 55)}...`;
}
