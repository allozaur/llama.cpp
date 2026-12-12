import type { ToolActivity } from '@ggml-org/llama-harness';
import { AttachmentType, ReasoningEffort, ToolSource } from '#lib/chat/enums/index.ts';
import type { ChatMessageTimings, ChatMessageType, ChatRole } from '#lib/chat/types/chat.js';
import type { Group } from '#lib/chat/types/groups.js';

/**
 * @deprecated Legacy per-conversation MCP server flags. MCP server enabled
 * state is global now; per-conversation tool policy lives in
 * `disabledTools` / `disabledToolCategories`. Read by the migration only.
 */
export interface McpServerOverride {
	serverId: string;
	enabled: boolean;
}

/** A prompt kept in the library, to send in a chat or to use as a system message. */
export interface DatabasePrompt {
	id: string;
	name: string;
	content: string;
	/** Epoch ms of the last edit to the name, description or content. */
	lastModified: number;
	description?: string;
	/** Other lines of its file's frontmatter, kept as written. */
	frontmatter?: string;
	/** Its file in the prompts folder, and the file's text when the two were last in step. */
	file?: { name: string; text: string };
}

export interface DatabaseSession {
	currNode: string | null;
	/** Short text the sidebar and search show the session under. */
	title: string;
	/**
	 * One-line gist of what the session is about and where it stands, written by its agent
	 * with the update_session tool at the end of each turn. Shown under the title in the
	 * sidebar and by search_chats; empty until the agent has written one.
	 */
	summary?: string;
	id: string;
	lastModified: number;
	/** @deprecated See {@link McpServerOverride}. Kept on rows for downgrade compatibility. */
	mcpServerOverrides?: McpServerOverride[];
	thinkingEnabled?: boolean;
	reasoningEffort?: ReasoningEffort;
	/** Working directory tool calls run against, shown on the sidebar row: the first of `folders`. */
	cwd?: string;
	/** Every folder the session works in, `cwd` first. Absent on a row with one folder or none. */
	folders?: string[];
	/**
	 * Started with the agent on: an agent session, where one without the mark is a plain chat.
	 * A row from before the mark counts as one when it has a working directory.
	 */
	agent?: boolean;
	/**
	 * A reply finished while the session was not on screen and nobody has read
	 * it since. Set when a generation ends off-screen, cleared when the session
	 * is opened; absent for a session that has never been left unread.
	 */
	unread?: boolean;
	/**
	 * The session's own git worktree of `cwd`'s repository, made when it started with the Worktree
	 * box ticked: its tools run there. Kept apart so the worktree is removed with the session.
	 */
	worktree?: string;
	/**
	 * Each folder's worktree, by folder, in a session started with the Worktree box ticked: present
	 * (if empty) in such a session, so a folder added later gets one too. A folder removed keeps its
	 * entry, so its worktree still goes with the session.
	 */
	worktrees?: Record<string, string>;
	/** Tool keys disabled for this conversation, incl. server-scoped MCP group keys (`mcp:<serverId>`) */
	disabledTools?: string[];
	/** Tool categories disabled for this conversation */
	disabledToolCategories?: ToolSource[];
	forkedFromConversationId?: string;
	/**
	 * The coding agent whose own record the session is, e.g. `pi`: its messages here are a copy,
	 * rebuilt from that record when it changed, and only the row is synced.
	 */
	harness?: string;
	/** The session's id in the agent's record, where it isn't the row's (an imported session). */
	harnessSessionId?: string;
	/** When the copy here was last in step with the agent's record, in milliseconds. */
	harnessSynced?: number;
	/** Out of every sidebar section, found through the search dialog, its pin and group kept. */
	archived?: boolean;
	/** Sidebar group the conversation is sorted into. */
	groupId?: string;
	pinned?: boolean;
}

export interface DatabaseMessageExtraAudioFile {
	type: AttachmentType.AUDIO;
	name: string;
	size?: number;
	base64Data: string;
	mimeType: string;
	/** Recorded in the app as a voice message, as opposed to an uploaded audio file. */
	voice?: true;
	/** What was said, for reading; a model without audio input gets it in place of the audio. */
	transcript?: string;
	/** Normalised 0..1 waveform of the clip; computed from the audio when left out. */
	peaks?: number[];
	durationMs?: number;
}

export interface DatabaseMessageExtraVideoFile {
	type: AttachmentType.VIDEO;
	name: string;
	size?: number;
	base64Data: string;
	mimeType: string;
}

export interface DatabaseMessageExtraImageFile {
	type: AttachmentType.IMAGE;
	name: string;
	size?: number;
	base64Url: string;
}

/**
 * Legacy format from the old UI — pasted content was stored as "context" type
 * @deprecated Use DatabaseMessageExtraTextFile instead
 */
export interface DatabaseMessageExtraLegacyContext {
	type: AttachmentType.LEGACY_CONTEXT;
	name: string;
	size?: number;
	content: string;
}

export interface DatabaseMessageExtraPdfFile {
	type: AttachmentType.PDF;
	base64Data: string;
	name: string;
	size?: number;
	content: string;
	images?: string[];
	processedAsImages: boolean;
}

export interface DatabaseMessageExtraTextFile {
	type: AttachmentType.TEXT;
	name: string;
	size?: number;
	content: string;
}

export interface DatabaseMessageExtraMcpPrompt {
	type: AttachmentType.MCP_PROMPT;
	name: string;
	size?: number;
	serverName: string;
	promptName: string;
	content: string;
	arguments?: Record<string, string>;
}

export interface DatabaseMessageExtraMcpResource {
	type: AttachmentType.MCP_RESOURCE;
	name: string;
	size?: number;
	uri: string;
	serverName: string;
	content: string;
	mimeType?: string;
}

/**
 * A prompt on a message. Sent with a message it carries the prompt's text. On a system
 * message made from a prompt it is a link: the message holds the text, and `promptId` names
 * the prompt in the library or, with the id its source gave it, the prompt of an extension.
 */
export interface DatabaseMessageExtraPrompt {
	type: AttachmentType.PROMPT;
	name: string;
	size?: number;
	promptId: string;
	content?: string;
}

/** What a system message keeps of the prompt it is made from. */
export type PromptLink = Pick<DatabaseMessageExtraPrompt, 'name' | 'promptId'>;

export type DatabaseMessageExtra =
	| DatabaseMessageExtraImageFile
	| DatabaseMessageExtraTextFile
	| DatabaseMessageExtraAudioFile
	| DatabaseMessageExtraVideoFile
	| DatabaseMessageExtraPdfFile
	| DatabaseMessageExtraMcpPrompt
	| DatabaseMessageExtraMcpResource
	| DatabaseMessageExtraPrompt
	| DatabaseMessageExtraLegacyContext;

export interface DatabaseMessage {
	id: string;
	convId: string;
	type: ChatMessageType;
	timestamp: number;
	role: ChatRole;
	content: string;
	parent: string | null;
	/**
	 * @deprecated - left for backward compatibility
	 */
	thinking?: string;
	/** Reasoning content produced by the model (separate from visible content) */
	reasoningContent?: string;
	/** Serialized JSON array of tool calls made by assistant messages */
	toolCalls?: string;
	/** Chat completion id streamed by the server, used to target realtime control (e.g. end reasoning) */
	completionId?: string;
	/** Tool call ID for tool result messages (role: 'tool') */
	toolCallId?: string;
	/** Working directory the tool call ran with (sent via the x-tool-cwd header), stored per call so the UI can show it accurately even after the conversation cwd changes */
	toolCwd?: string;
	/** Internal flag marking a UI-generated message (e.g. a cwd change). The row is sent to the model as a "user" turn so chat templates accept it; the flag is only read by the renderer. */
	isSynthetic?: boolean;
	/** Steps a compaction node keeps as written before it, read by the model after its summary */
	kept?: number;
	/** What the tool calls a compaction node summarizes acted on, its earlier compactions' included */
	toolActivity?: ToolActivity;
	children: string[];
	extra?: DatabaseMessageExtra[];
	timings?: ChatMessageTimings;
	model?: string;
}

export type ExportedSession = {
	/**
	 * The session row. `conv` is the key the legacy JSON export carries it under
	 * (the JSONL format inlines its fields into the session record), so the name
	 * stays for files already written.
	 */
	conv: DatabaseSession;
	/** The session's group, so an import elsewhere can sort it into one of that name. */
	group?: Pick<Group, 'id' | 'name'>;
	messages: DatabaseMessage[];
};

export type ExportedSessions = ExportedSession | ExportedSession[];
