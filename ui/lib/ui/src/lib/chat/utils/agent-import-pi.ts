import {
	type AgentImportSession,
	type AgentImportTurn,
	imageExtra,
	parseJsonLines,
	toMilliseconds
} from './agent-import.ts';
import { AgentImportSource } from '#lib/chat/enums/agent-import.enums.ts';
import { MessageRole } from '#lib/chat/enums/index.ts';
import type { ApiChatCompletionToolCall, DatabaseMessageExtra } from '#lib/chat/types/index.ts';

type Json = Record<string, unknown>;

const PI_HARNESS = 'pi';
const ENTRY_MESSAGE = 'message';
const ENTRY_SESSION = 'session';
const ENTRY_SESSION_INFO = 'session_info';
// what Llama Code put before a prompt when Pi's history had to be rebuilt: not typed by the user
const TRANSCRIPT_BLOCK = /^<conversation_so_far>[\s\S]*?<\/conversation_so_far>\s*/;

function parts(content: unknown): Json[] {
	return Array.isArray(content) ? (content as Json[]) : [];
}

function textOf(content: unknown): string {
	if (typeof content === 'string') return content;

	return parts(content)
		.filter((part) => part.type === 'text' && typeof part.text === 'string')
		.map((part) => part.text as string)
		.join('\n');
}

function imagesOf(content: unknown): DatabaseMessageExtra[] {
	return parts(content)
		.filter((part) => part.type === 'image' && typeof part.data === 'string')
		.map((part, index) =>
			imageExtra(index, part.data as string, String(part.mimeType ?? 'image/png'))
		);
}

/** The entries from the session's last one back to the first, in reading order: the branch it ended on. */
function activeBranch(entries: Json[]): Json[] {
	const byId = new Map<string, Json>();

	for (const entry of entries) {
		if (typeof entry.id === 'string') byId.set(entry.id, entry);
	}

	const branch: Json[] = [];
	const seen = new Set<Json>();

	for (
		let current: Json | undefined = entries.findLast((entry) => entry.type === ENTRY_MESSAGE);
		current && !seen.has(current);
		current = typeof current.parentId === 'string' ? byId.get(current.parentId) : undefined
	) {
		seen.add(current);
		branch.push(current);
	}

	return branch.reverse();
}

function toolCallsOf(content: unknown): ApiChatCompletionToolCall[] {
	return parts(content)
		.filter((part) => part.type === 'toolCall' && typeof part.name === 'string' && part.name)
		.map((part) => ({
			function: { arguments: JSON.stringify(part.arguments ?? {}), name: part.name as string },
			id: String(part.id ?? ''),
			type: 'function'
		}));
}

function turnOf(message: Json): AgentImportTurn | null {
	const timestamp = toMilliseconds(message.timestamp);

	switch (message.role) {
		case 'user':
			return {
				content: textOf(message.content).replace(TRANSCRIPT_BLOCK, '').trim(),
				extra: imagesOf(message.content),
				role: MessageRole.USER,
				timestamp
			};

		case 'assistant':
			return {
				content: textOf(message.content).trim(),
				model: typeof message.model === 'string' ? message.model : undefined,
				reasoningContent:
					parts(message.content)
						.filter((part) => part.type === 'thinking' && typeof part.thinking === 'string')
						.map((part) => part.thinking as string)
						.join('\n\n') || undefined,
				role: MessageRole.ASSISTANT,
				timestamp,
				toolCalls: toolCallsOf(message.content)
			};

		case 'toolResult':
			return {
				content: textOf(message.content),
				role: MessageRole.TOOL,
				timestamp,
				toolCallId: typeof message.toolCallId === 'string' ? message.toolCallId : undefined
			};

		default:
			// Pi's system prompt and its own notes are not part of the chat
			return null;
	}
}

/** Whether a file is a Pi session: its first line is Pi's session header. */
export function isPiSession(head: string): boolean {
	const [first] = parseJsonLines(head.split('\n', 1)[0]);

	return first?.type === ENTRY_SESSION && typeof first.cwd === 'string';
}

/**
 * Parses a Pi session (`~/.pi/agent/sessions/<folder>/<time>_<id>.jsonl`), the branch it ended
 * on: user text and images, assistant text, thinking and tool calls, and the text of each tool
 * result. The session keeps its id and its folder, so Pi can go on with it.
 */
export function parsePiSession(text: string): AgentImportSession | null {
	const entries = parseJsonLines(text);
	const header = entries.find((entry) => entry.type === ENTRY_SESSION);

	if (!header || typeof header.id !== 'string') return null;

	const name = entries.findLast(
		(entry) => entry.type === ENTRY_SESSION_INFO && typeof entry.name === 'string'
	)?.name as string | undefined;
	const turns = activeBranch(entries)
		.filter((entry) => entry.type === ENTRY_MESSAGE)
		.map((entry) => turnOf(entry.message as Json))
		.filter((turn): turn is AgentImportTurn => turn !== null);

	return {
		cwd: typeof header.cwd === 'string' ? header.cwd : undefined,
		harness: PI_HARNESS,
		id: header.id,
		name,
		source: AgentImportSource.PI,
		turns
	};
}
