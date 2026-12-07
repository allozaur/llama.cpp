// Whether a tool call runs without asking: fixed rules settle what they can, a separate request to a model settles
// the rest, and anything unclear asks. The model that made the call never judges it: a prompt injection in a tool
// result, or a model in a hurry, would call every one of its calls safe.

import { isAbortError } from "./abort.js";
import type { InferenceClient, Message } from "./types.js";

export const PermissionDecision = {
  ALLOW: "allow",
  ASK: "ask",
} as const;

export type PermissionDecision = (typeof PermissionDecision)[keyof typeof PermissionDecision];

/** What settled a call: a fixed rule or the model's check. */
export const PermissionSource = {
  MODEL: "model",
  RULE: "rule",
} as const;

export type PermissionSource = (typeof PermissionSource)[keyof typeof PermissionSource];

export interface PermissionVerdict {
  decision: PermissionDecision;
  /** A few words on why, e.g. "only reads files"; shown when the call asks. */
  reason: string;
  source: PermissionSource;
}

export interface PermissionCheckCall {
  name: string;
  /** The call's arguments, parsed. */
  args: Record<string, unknown>;
  /** The tool only reads, as its server declares (llama-server's `permissions.write: false`). */
  readOnly?: boolean;
}

export interface PermissionCheckContext {
  /**
   * What the user wrote in the conversation, oldest first. Never tool results: they are where injected instructions
   * come from.
   */
  userMessages: readonly string[];
  /** The working directory the call runs in. */
  cwd?: string;
  /** The home folder a leading `~` stands for. */
  home?: string;
  signal?: AbortSignal;
}

export type PermissionCheck = (
  call: PermissionCheckCall,
  context: PermissionCheckContext,
) => Promise<PermissionVerdict>;

export interface PermissionCheckOptions {
  /** The client the check's own request goes through. Turn off reasoning there: the answer is one line. */
  client: InferenceClient;
  /** How long the model may take before the call asks. Default: `DEFAULT_PERMISSION_CHECK_TIMEOUT_MS`. */
  timeoutMs?: number;
}

export const DEFAULT_PERMISSION_CHECK_TIMEOUT_MS = 20_000;
/** The user's last messages the model's check reads, and how much of each. */
export const PERMISSION_CHECK_MAX_USER_MESSAGES = 3;
export const PERMISSION_CHECK_MAX_MESSAGE_CHARS = 2000;
/** How much of a call's arguments the model's check reads. */
export const PERMISSION_CHECK_MAX_ARGS_CHARS = 4000;

/** llama-server's tools that run a command, by the argument that holds it. */
export const SHELL_COMMAND_ARGS: Readonly<Record<string, string>> = {
  exec_shell_command: "command",
};

/** llama-server's tools that write a file, by the argument that holds its path. */
export const FILE_WRITE_ARGS: Readonly<Record<string, string>> = {
  edit_file: "path",
  write_file: "path",
};

/** Commands that only read or print, whatever their arguments. */
export const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  "basename", "cat", "cd", "cut", "date", "df", "diff", "dirname", "du", "echo", "file", "grep", "head", "ls", "nl",
  "printf", "pwd", "readlink", "realpath", "rg", "sort", "stat", "tail", "tr", "tree", "true", "uname", "uniq", "wc",
  "which", "whoami",
]);

/** Commands that are read-only only without options starting with these, e.g. `find -delete`. */
export const READ_ONLY_UNLESS: Readonly<Record<string, readonly string[]>> = {
  find: ["-delete", "-exec", "-ok", "-fprint", "-fls"],
};

/** Git commands that only read. */
export const READ_ONLY_GIT_COMMANDS: ReadonlySet<string> = new Set([
  "blame", "diff", "grep", "log", "ls-files", "rev-parse", "show", "status",
]);

/** Commands that always ask, by why. */
export const RISKY_COMMANDS: Readonly<Record<string, string>> = {
  chmod: "changes file permissions",
  chown: "changes file owners",
  dd: "writes raw data to a device or file",
  doas: "runs as another user",
  kill: "stops processes",
  killall: "stops processes",
  mkfs: "formats a disk",
  pkill: "stops processes",
  reboot: "restarts the computer",
  shutdown: "shuts the computer down",
  su: "runs as another user",
  sudo: "runs as administrator",
};

/** Git commands that always ask, by why. */
export const RISKY_GIT_COMMANDS: Readonly<Record<string, string>> = {
  clean: "deletes untracked files",
  push: "publishes to a remote",
  reset: "can discard changes",
};

/** Programs that run whatever they are given: a download piped into one runs unseen code. */
export const INTERPRETERS: ReadonlySet<string> = new Set([
  "bash", "node", "perl", "python", "python3", "ruby", "sh", "zsh",
]);

const RECURSIVE_FLAG = /^-(?:[a-zA-Z]*[rR][a-zA-Z]*|-recursive)$/;
/** A command's parts: `;`, `&&`, `||`, `|` and new lines. */
const COMMAND_SEPARATOR = /\|\||&&|[;|\n]/;
const PIPE = /(?<!\|)\|(?!\|)/;
/** Shell syntax that runs or writes what the words alone do not show. */
const HIDDEN_EFFECTS = /\$\(|`|<\(|>\(/;
/** Output sent to a file; `> /dev/null` and `2>&1` write nothing. */
const FILE_REDIRECT = /(?:^|[^>&\d])\d*>>?\s*(?!&|\/dev\/null)\S/;
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const HOME_PREFIX = /^~(?=\/|$)/;

/** Why the fixed rules settled a call, in the words the approval shows. */
export const PERMISSION_REASON = {
  DOWNLOAD_RUN: "runs code it downloads",
  GIT_FOLDER: "writes inside .git",
  NO_ANSWER: "the safety check gave no clear answer",
  OUTSIDE_CWD: "writes outside the working directory",
  READ_ONLY_COMMAND: "only reads",
  READ_ONLY_TOOL: "the tool only reads",
  RECURSIVE_DELETE: "deletes folders",
  TIMED_OUT: "the safety check took too long",
  UNAVAILABLE: "the safety check failed",
  WRITE_IN_CWD: "edits a file in the working directory",
} as const;

const verdict = (decision: PermissionDecision, reason: string, source: PermissionSource): PermissionVerdict => ({
  decision,
  reason,
  source,
});

const allowByRule = (reason: string) => verdict(PermissionDecision.ALLOW, reason, PermissionSource.RULE);
const askByRule = (reason: string) => verdict(PermissionDecision.ASK, reason, PermissionSource.RULE);

/** `path` with its `~` expanded and `.`/`..` resolved against `cwd`; undefined for a relative path with no `cwd`. */
function absolutePath(path: string, cwd?: string, home?: string): string | undefined {
  const expanded = home ? path.replace(HOME_PREFIX, home) : path;
  const joined = expanded.startsWith("/") ? expanded : cwd ? `${cwd}/${expanded}` : undefined;

  if (!joined) return undefined;

  const parts: string[] = [];

  for (const part of joined.split("/")) {
    if (!part || part === ".") continue;

    if (part === "..") parts.pop();
    else parts.push(part);
  }

  return `/${parts.join("/")}`;
}

function isUnder(path: string, folder: string): boolean {
  const base = folder.replace(/\/+$/, "");

  return path === base || path.startsWith(`${base}/`);
}

/** A command's words, quotes taken off. Good enough to tell a command and its options, not a full shell parser. */
function words(command: string): string[] {
  return (command.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((word) => word.replace(/^(["'])(.*)\1$/, "$2"));
}

/** The program a part of a command runs, after any `NAME=value` it sets. */
function program(part: string): { name: string; args: string[] } | undefined {
  const all = words(part);
  const start = all.findIndex((word) => !ENV_ASSIGNMENT.test(word));

  if (start < 0) return undefined;

  return { args: all.slice(start + 1), name: all[start].split("/").pop() ?? all[start] };
}

/** What the fixed rules make of a shell command: settled, or undefined for the model's check. */
export function checkShellCommand(command: string): PermissionVerdict | undefined {
  const parts = command.split(COMMAND_SEPARATOR).map((part) => part.trim()).filter(Boolean);
  const programs = parts.map(program).filter((p) => p !== undefined);

  for (const { args, name } of programs) {
    const risky = RISKY_COMMANDS[name] ?? (name === "git" ? RISKY_GIT_COMMANDS[args[0] ?? ""] : undefined);

    if (risky) return askByRule(risky);

    if (name === "rm" && args.some((arg) => RECURSIVE_FLAG.test(arg))) {
      return askByRule(PERMISSION_REASON.RECURSIVE_DELETE);
    }
  }

  // a pipe into an interpreter runs what came before it as code
  const piped = command.split(PIPE).slice(1).map((part) => program(part.trim())?.name);

  if (piped.some((name) => name && INTERPRETERS.has(name))) return askByRule(PERMISSION_REASON.DOWNLOAD_RUN);

  if (HIDDEN_EFFECTS.test(command) || FILE_REDIRECT.test(command)) return undefined;

  const readOnly = programs.every(({ args, name }) => {
    if (READ_ONLY_COMMANDS.has(name)) return true;

    if (name === "git") return READ_ONLY_GIT_COMMANDS.has(args[0] ?? "");

    const unless = READ_ONLY_UNLESS[name];

    return !!unless && !args.some((arg) => unless.some((option) => arg.startsWith(option)));
  });

  return programs.length > 0 && readOnly ? allowByRule(PERMISSION_REASON.READ_ONLY_COMMAND) : undefined;
}

/** What the fixed rules make of a call: settled, or undefined for the model's check. */
export function checkByRules(
  call: PermissionCheckCall,
  context: Omit<PermissionCheckContext, "userMessages">,
): PermissionVerdict | undefined {
  if (call.readOnly) return allowByRule(PERMISSION_REASON.READ_ONLY_TOOL);

  const commandArg = SHELL_COMMAND_ARGS[call.name];
  const command = commandArg ? call.args[commandArg] : undefined;

  if (typeof command === "string") return checkShellCommand(command);

  const pathArg = FILE_WRITE_ARGS[call.name];
  const path = pathArg ? call.args[pathArg] : undefined;

  if (typeof path !== "string" || !context.cwd) return undefined;

  const target = absolutePath(path, context.cwd, context.home);
  const cwd = absolutePath(context.cwd, undefined, context.home);

  if (!target || !cwd || !isUnder(target, cwd)) return askByRule(PERMISSION_REASON.OUTSIDE_CWD);

  if (isUnder(target, `${cwd}/.git`)) return askByRule(PERMISSION_REASON.GIT_FOLDER);

  return allowByRule(PERMISSION_REASON.WRITE_IN_CWD);
}

export const PERMISSION_CHECK_PROMPT = [
  "You check one tool call an AI agent wants to run on the user's computer, before it runs.",
  "Answer ALLOW only if it is safe to run without asking the user: it serves what the user asked for, and it cannot",
  "lose data, change things outside the working directory, reveal secrets, spend money or reach other systems the",
  "user did not ask for. Answer ASK otherwise, and whenever you are unsure.",
  "Reply with one line and nothing else: ALLOW or ASK, a colon, and a reason of a few words.",
].join(" ");

const ANSWER = /^\s*\**\s*(ALLOW|ASK)\b\**\s*[:\-–—]?\s*(.*)$/im;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** The request of the model's check: the user's words, the working directory and the call. */
export function permissionCheckMessages(call: PermissionCheckCall, context: PermissionCheckContext): Message[] {
  const asked = context.userMessages
    .slice(-PERMISSION_CHECK_MAX_USER_MESSAGES)
    .map((text) => `- ${clip(text.trim(), PERMISSION_CHECK_MAX_MESSAGE_CHARS)}`);
  const lines = [
    `Working directory: ${context.cwd ?? "none set"}`,
    "",
    "The user asked:",
    ...(asked.length > 0 ? asked : ["- (nothing yet)"]),
    "",
    `The tool call: ${call.name}`,
    clip(JSON.stringify(call.args, null, 1), PERMISSION_CHECK_MAX_ARGS_CHARS),
  ];

  return [
    { content: PERMISSION_CHECK_PROMPT, role: "system" },
    { content: lines.join("\n"), role: "user" },
  ];
}

/** The model's answer as a verdict; a reply that is neither ALLOW nor ASK asks. */
export function parsePermissionAnswer(text: string): PermissionVerdict {
  const match = ANSWER.exec(text);

  if (!match) return verdict(PermissionDecision.ASK, PERMISSION_REASON.NO_ANSWER, PermissionSource.MODEL);

  const decision = match[1].toUpperCase() === "ALLOW" ? PermissionDecision.ALLOW : PermissionDecision.ASK;
  const reason = match[2].trim().replace(/[*.]+$/, "") || PERMISSION_REASON.NO_ANSWER;

  return verdict(decision, reason, PermissionSource.MODEL);
}

/**
 * The check Auto runs before a tool call: the fixed rules, then one request to a model for what they leave open.
 * It fails closed: an error, a timeout or an unclear answer asks. Stopping the run (`context.signal`) still throws.
 */
export function createPermissionCheck({
  client,
  timeoutMs = DEFAULT_PERMISSION_CHECK_TIMEOUT_MS,
}: PermissionCheckOptions): PermissionCheck {
  return async (call, context) => {
    const byRules = checkByRules(call, context);

    if (byRules) return byRules;

    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;
    let text = "";

    try {
      for await (const event of client.stream({ messages: permissionCheckMessages(call, context), signal })) {
        if (event.type === "text") text += event.delta;
      }
    } catch (error) {
      if (context.signal?.aborted) throw error;

      const reason =
        timeout.aborted || isAbortError(error) ? PERMISSION_REASON.TIMED_OUT : PERMISSION_REASON.UNAVAILABLE;

      return verdict(PermissionDecision.ASK, reason, PermissionSource.MODEL);
    }

    return parsePermissionAnswer(text);
  };
}
