/**
 * SessionMetadataService - executor for the update_session browser tool
 *
 * Writes the title and summary of a session row and mirrors the change into
 * conversationsStore, so the sidebar and the chat header follow what the model
 * just wrote. Reads and writes go through DatabaseService; only these two
 * fields are ever touched.
 */

import {
	SESSION_METADATA_SUMMARY_MAX_CHARS,
	SESSION_METADATA_TITLE_MAX_CHARS
} from '#lib/constants/index.ts';
import { DatabaseService } from '#lib/services/database.service.ts';
// direct import, not the barrel, to avoid a circular dependency
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import type { DatabaseSession } from '#lib/types/database.js';
import type { ToolExecutionResult } from '#lib/types/index.ts';

/** Why a call was refused, reported to the model as the tool result */
class SessionMetadataError extends Error {}

/**
 * Reads one string parameter, refusing anything that is not a string.
 *
 * @param args - Tool arguments as parsed from the call
 * @param key - Parameter name
 * @returns The value, or undefined when absent
 */
function readText(args: Record<string, unknown>, key: string): string | undefined {
	const value = args[key];

	if (value === undefined || value === null) return undefined;

	if (typeof value !== 'string') {
		throw new SessionMetadataError(`${key} must be a string`);
	}

	return value;
}

/**
 * Validates a title: a session always has one, so an empty title is a mistake
 * rather than a clear request.
 */
function validTitle(raw: string): string {
	const title = raw.trim();

	if (!title) throw new SessionMetadataError('title cannot be empty');

	if (title.length > SESSION_METADATA_TITLE_MAX_CHARS) {
		throw new SessionMetadataError(
			`title is ${title.length} chars, the limit is ${SESSION_METADATA_TITLE_MAX_CHARS}`
		);
	}

	return title;
}

/** Validates a summary; an empty one clears the field. */
function validSummary(raw: string): string {
	const summary = raw.trim();

	if (summary.length > SESSION_METADATA_SUMMARY_MAX_CHARS) {
		throw new SessionMetadataError(
			`summary is ${summary.length} chars, the limit is ${SESSION_METADATA_SUMMARY_MAX_CHARS}`
		);
	}

	return summary;
}

export class SessionMetadataService {
	/**
	 * Applies one metadata update.
	 *
	 * @param args - Tool arguments (`title`, `summary`, `session_id`)
	 * @param currentSessionId - Session the running turn belongs to, the default target
	 * @returns The tool result, naming the fields it wrote
	 */
	static async executeTool(
		args: Record<string, unknown>,
		currentSessionId?: string
	): Promise<ToolExecutionResult> {
		try {
			const sessionId = typeof args.session_id === 'string' ? args.session_id : currentSessionId;
			const rawTitle = readText(args, 'title');
			const rawSummary = readText(args, 'summary');
			const updates: Partial<Omit<DatabaseSession, 'id'>> = {};

			if (rawTitle !== undefined) updates.title = validTitle(rawTitle);
			if (rawSummary !== undefined) updates.summary = validSummary(rawSummary);

			if (!sessionId) {
				throw new SessionMetadataError(
					'no session to edit: pass session_id, or call this from inside a chat'
				);
			}

			if (Object.keys(updates).length === 0) {
				throw new SessionMetadataError('nothing to change: pass title and/or summary');
			}

			const session = await DatabaseService.getSession(sessionId);

			if (!session) {
				throw new SessionMetadataError(
					`session ${sessionId} not found; search_chats lists the session ids you can use`
				);
			}

			await DatabaseService.updateSession(sessionId, updates);
			conversationsStore.applyConversationUpdate(sessionId, updates);

			const written = Object.entries(updates)
				.map(([field, value]) => `${field}=${JSON.stringify(value)}`)
				.join(', ');

			return { content: `Updated session ${sessionId}: ${written}`, isError: false };
		} catch (err) {
			if (err instanceof SessionMetadataError) {
				return { content: `Error: ${err.message}`, isError: true };
			}

			throw err;
		}
	}
}
