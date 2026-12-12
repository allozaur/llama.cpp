/**
 * The part of Pi's RPC protocol (`pi --mode rpc`) the app uses, and what it shares with the
 * extension llama-server loads into every Pi session (tools/server/server-agent.cpp).
 */

// the extension's confirm dialog before a tool call, and its command that reports and sets the tools
export const PI_PERMISSION_DIALOG_TITLE = 'llama-harness:tool-permission';
// the extension's input dialog that has the app run one of its own tools, e.g. the browser's
export const PI_CLIENT_TOOL_DIALOG_TITLE = 'llama-harness:client-tool';
// a prompt that starts with it runs one of Pi's commands
export const PI_COMMAND_PREFIX = '/';
export const PI_TOOLS_COMMAND = 'llama-harness-tools';
export const PI_TOOLS_NOTIFICATION_PREFIX = 'llama-harness:tools ';
// Pi's built-in provider for llama-server
export const PI_PROVIDER = 'llama.cpp';
/** How a prompt sent while Pi runs reaches it: steered into that run, before its next model call. */
export const PI_STREAMING_BEHAVIOR = 'steer';

export interface PiImageContent {
	data: string;
	mimeType: string;
	type: 'image';
}

export type PiContentPart =
	| { text: string; type: 'text' }
	| { thinking: string; type: 'thinking' }
	| { arguments?: Record<string, unknown>; id: string; name: string; type: 'toolCall' }
	| PiImageContent;

export interface PiUsage {
	cacheRead?: number;
	input?: number;
	output?: number;
}

export interface PiMessage {
	content?: string | PiContentPart[];
	errorMessage?: string;
	model?: string;
	role: string;
	stopReason?: string;
	usage?: PiUsage;
}

export interface PiToolResult {
	content?: PiContentPart[];
}

export type PiAssistantUpdate =
	| { delta: string; type: 'text_delta' | 'thinking_delta' }
	| { contentIndex: number; id: string; toolName: string; type: 'toolcall_start' }
	| { contentIndex: number; delta: string; type: 'toolcall_delta' }
	| {
			contentIndex: number;
			toolCall: { arguments?: Record<string, unknown>; id: string; name: string };
			type: 'toolcall_end';
	  }
	| { type: 'other' };

export interface PiDialogRequest {
	id: string;
	message?: string;
	method: string;
	placeholder?: string;
	title?: string;
	type: 'extension_ui_request';
}

/** What Pi writes, command responses left out: the session resolves those. */
export type PiRecord =
	| { message: PiMessage; type: 'message_start' | 'message_end' }
	| { assistantMessageEvent: PiAssistantUpdate; type: 'message_update' }
	| {
			args: Record<string, unknown>;
			toolCallId: string;
			toolName: string;
			type: 'tool_execution_start';
	  }
	| { partialResult?: PiToolResult; toolCallId: string; type: 'tool_execution_update' }
	| {
			durationMs?: number;
			isError: boolean;
			result?: PiToolResult;
			toolCallId: string;
			toolName: string;
			type: 'tool_execution_end';
	  }
	| { type: 'turn_end' }
	| { aborted?: boolean; type: 'agent_settled' }
	| PiDialogRequest
	// the server's own record: the Pi process is gone
	| { message: string; type: 'bridge_error' };

export type PiCommand =
	| { type: 'abort' | 'get_messages' | 'new_session' }
	| {
			images?: PiImageContent[];
			message: string;
			streamingBehavior?: typeof PI_STREAMING_BEHAVIOR;
			type: 'prompt';
	  }
	| { modelId: string; provider: string; type: 'set_model' };

export type PiDialogResponse = { id: string; type: 'extension_ui_response' } & (
	| { cancelled: true }
	| { confirmed: boolean }
	| { value: string }
);

/** One Pi process behind llama-server: its records, and its commands. */
export interface PiSession {
	/** Resolves with the data of Pi's response to the command. */
	command<T = unknown>(command: PiCommand): Promise<T>;
	records: AsyncIterable<PiRecord>;
	respond(response: PiDialogResponse): Promise<void>;
}

export interface PiToolInfo {
	description?: string;
	name: string;
	parameters?: Record<string, unknown>;
}

export interface PiToolsReport {
	/** The tools Pi offers the model. */
	active: string[];
	tools: PiToolInfo[];
}

/** The tools to offer the model: Pi's own by name, and the app's own for Pi to register. */
export interface PiToolSelection {
	active: string[];
	client: PiToolInfo[];
	/** Every folder the conversation works in, the one Pi runs in first. */
	folders?: PiFolder[];
}

/** A folder of the conversation, and where its tools work on it: the folder, or its worktree copy. */
export interface PiFolder {
	/** The worktree's branch, when the folder is worked on in a worktree. */
	branch?: string;
	folder: string;
	path: string;
}

/** A tool call, in the extension's permission dialog and in its client tool dialog. */
export interface PiPermissionRequest {
	input: Record<string, unknown>;
	toolCallId: string;
	toolName: string;
}

/** An answer to Pi's question whether to trust a folder's project files: for this run, or saved for good. */
export type PiTrust = 'yes' | 'no' | 'always' | 'never';

/** A session Pi keeps on the server's machine, as the server lists it. */
export interface PiStoredSession {
	created: string;
	cwd: string;
	id: string;
	/** Milliseconds. */
	modified: number;
	size: number;
	/** Its name, else its first prompt. */
	title: string;
}
