/**
 * A Pi session behind llama-server (`--agent pi`): the server starts one `pi --mode rpc` process
 * per session id and relays its JSONL as it is. Every record comes on one streamed response; a
 * command is a POST, answered by a `response` record on the stream.
 */

import type {
	PiCommand,
	PiDialogResponse,
	PiRecord,
	PiSession,
	PiStoredSession,
	PiTrust
} from '#lib/chat/agents/pi/protocol.ts';
import { NEWLINE } from '#lib/chat/constants/index.ts';
import { AgentImportSource } from '#lib/chat/enums/agent-import.enums.ts';
import { getJsonHeaders } from '#lib/chat/utils/api-headers.ts';
import { createAsyncQueue } from '#lib/chat/utils/async-queue.ts';
import { serverUrl } from '#lib/chat/utils/server-config.ts';

const SESSIONS_PATH = '/agent/sessions';
const RESPONSE_RECORD = 'response';
const COMMAND_ID_PREFIX = 'llama-chat-';
const FLAG_ON = '1';
const HTTP_CONFLICT = 409;
// a Pi session imported into the app keeps Pi's id after this prefix (`agentImportConversationId`)
const IMPORTED_PREFIX = `${AgentImportSource.PI}-`;

export const PI_STREAM_ENDED_ERROR = 'Pi stopped answering.';

export interface PiSessionOptions {
	/** The folder Pi works in. A session whose folder changed gets a new Pi process. */
	cwd?: string;
	/** A session Pi does not store, e.g. one that only lists the tools. */
	ephemeral?: boolean;
	/** The llama-server model Pi starts with. */
	model?: string;
	/** Follows the run in progress from its first record, e.g. after a reload, and starts nothing. */
	replay?: boolean;
	/** The answer to Pi's question whether to trust the folder's project files. */
	trust?: PiTrust;
}

/** Pi asks whether to trust the project files in `folder` before it starts there. */
export class PiTrustError extends Error {
	constructor(readonly folder: string) {
		super(`Pi asks whether to trust the project files in ${folder}.`);
	}
}

/** The id of the Pi session a conversation runs: its own, or that of the Pi session it was imported from. */
export function piSessionIdOf(conversationId: string): string {
	return conversationId.startsWith(IMPORTED_PREFIX)
		? conversationId.slice(IMPORTED_PREFIX.length)
		: conversationId;
}

interface PiResponseRecord {
	command?: string;
	data?: unknown;
	error?: string;
	id?: string;
	success: boolean;
	type: typeof RESPONSE_RECORD;
}

interface PendingCommand {
	reject(error: Error): void;
	resolve(data: unknown): void;
}

let commandCount = 0;

/** Opens the session's stream, which starts its Pi process when there is none. Abort the signal to close it. */
export async function openPiSession(
	sessionId: string,
	{ cwd, ephemeral, model, replay, trust }: PiSessionOptions,
	signal: AbortSignal
): Promise<PiSession> {
	const sessionUrl = serverUrl(`${SESSIONS_PATH}/${encodeURIComponent(sessionId)}`);
	const query = new URLSearchParams({
		...(cwd ? { cwd } : {}),
		...(model ? { model } : {}),
		...(ephemeral ? { ephemeral: FLAG_ON } : {}),
		...(replay ? { replay: FLAG_ON } : {}),
		...(trust ? { trust } : {})
	});
	const response = await fetch(`${sessionUrl}/events?${query}`, {
		headers: getJsonHeaders(),
		signal
	});

	if (response.status === HTTP_CONFLICT) {
		const { trust: asked } = (await response.json().catch(() => ({}))) as {
			trust?: { folder?: string };
		};

		if (asked?.folder) throw new PiTrustError(asked.folder);
	}

	if (!response.ok || !response.body) throw new Error(await errorMessage(response));

	const records = createAsyncQueue<PiRecord>();
	const pending = new Map<string, PendingCommand>();
	const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
	const failPending = (message: string) => {
		for (const { reject } of pending.values()) reject(new Error(message));

		pending.clear();
	};
	const take = (line: string) => {
		let record: PiRecord | PiResponseRecord;

		try {
			record = JSON.parse(line);
		} catch {
			// not a record, e.g. a warning Node printed
			return;
		}

		if (record.type !== RESPONSE_RECORD) {
			if (record.type === 'bridge_error') failPending(record.message);

			records.push(record);

			return;
		}

		const command = pending.get(record.id ?? '');

		pending.delete(record.id ?? '');

		if (record.success) command?.resolve(record.data);
		else command?.reject(new Error(record.error ?? `Pi refused the ${record.command} command.`));
	};

	void (async () => {
		let buffer = '';

		try {
			while (true) {
				const { done, value } = await reader.read();

				if (done) break;

				buffer += value;

				for (let end = buffer.indexOf(NEWLINE); end >= 0; end = buffer.indexOf(NEWLINE)) {
					const line = buffer.slice(0, end).trim();

					buffer = buffer.slice(end + 1);

					if (line) take(line);
				}
			}
		} catch {
			// a closed stream ends the session either way
		}

		failPending(PI_STREAM_ENDED_ERROR);
		records.close();
	})();

	async function post(body: object): Promise<void> {
		const result = await fetch(`${sessionUrl}/command`, {
			body: JSON.stringify(body),
			headers: getJsonHeaders(),
			method: 'POST'
		});

		if (!result.ok) throw new Error(await errorMessage(result));
	}

	return {
		async command<T>(command: PiCommand): Promise<T> {
			const id = `${COMMAND_ID_PREFIX}${++commandCount}`;
			const answer = new Promise<unknown>((resolve, reject) =>
				pending.set(id, { reject, resolve })
			);

			try {
				await post({ ...command, id });
			} catch (error) {
				pending.delete(id);

				throw error;
			}

			return (await answer) as T;
		},

		records,
		respond: (dialogResponse: PiDialogResponse) => post(dialogResponse)
	};
}

/** The sessions Pi keeps on the server's machine, newest first: Llama Code's and those run in a terminal. */
export async function listPiSessions(): Promise<PiStoredSession[]> {
	const response = await fetch(serverUrl(SESSIONS_PATH), { headers: getJsonHeaders() });

	if (!response.ok) throw new Error(await errorMessage(response));

	return ((await response.json()) as { sessions: PiStoredSession[] }).sessions;
}

/** A stored session's file, in Pi's format. */
export async function readPiSession(sessionId: string): Promise<string> {
	const response = await fetch(serverUrl(`${SESSIONS_PATH}/${encodeURIComponent(sessionId)}`), {
		headers: getJsonHeaders()
	});

	if (!response.ok) throw new Error(await errorMessage(response));

	return response.text();
}

/** Whether the server still has the session's last run to follow. */
export async function hasPiRun(sessionId: string): Promise<boolean> {
	const probe = new AbortController();

	try {
		const response = await fetch(
			serverUrl(`${SESSIONS_PATH}/${encodeURIComponent(sessionId)}/events?replay=${FLAG_ON}`),
			{ headers: getJsonHeaders(), signal: probe.signal }
		);

		return response.ok;
	} catch {
		return false;
	} finally {
		probe.abort();
	}
}

async function errorMessage(response: Response): Promise<string> {
	const text = await response.text();

	try {
		return (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? text;
	} catch {
		return text || response.statusText;
	}
}
