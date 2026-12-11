/**
 * SearchChatsService - executor for the search_chats browser tool
 *
 * Reads conversations and messages in readonly transactions; matching and formatting live in utils/search-chats.
 */

import { DatabaseService } from './database.service';
import type { DatabaseConversation, DatabaseMessage } from '#lib/types/database.js';
import type { ToolExecutionResult } from '#lib/types/index.ts';
import {
	parseSearchChatsParams,
	searchChats,
	SearchChatsError,
	type SearchChatsTimeRange
} from '#lib/utils/search-chats.ts';

function loadConversations(ids?: string[]): Promise<DatabaseConversation[]> {
	return DatabaseService.readOnly(async ({ conversations }) => {
		if (!ids) return conversations.getAll();

		const found: (DatabaseConversation | undefined)[] = await Promise.all(
			ids.map((id) => conversations.get(id))
		);

		return found.filter((c): c is DatabaseConversation => !!c);
	});
}

/** Attachment payloads (base64 media, file text) are dropped as rows stream in, only their names are kept */
function withoutPayloads({ extra, ...message }: DatabaseMessage): DatabaseMessage {
	return {
		...message,
		extra: extra?.map(({ name, type }) => ({ name, type })) as DatabaseMessage['extra']
	};
}

/** One transaction, so the range lookup and the read see the same data */
function loadMessages(
	convIds: string[] | null,
	range?: SearchChatsTimeRange
): Promise<DatabaseMessage[]> {
	return DatabaseService.readOnly(async ({ messages }) => {
		let ids = convIds;

		if (range) {
			const { from, to } = range;
			const query =
				from !== undefined && to !== undefined
					? IDBKeyRange.bound(from, to, false, true)
					: from !== undefined
						? IDBKeyRange.lowerBound(from)
						: IDBKeyRange.upperBound(to, true);
			const active = new Set<string>();

			let cursor = await messages.index('timestamp').openCursor(query);

			while (cursor) {
				active.add(cursor.value.convId);
				cursor = await cursor.continue();
			}

			ids = ids ? ids.filter((id) => active.has(id)) : [...active];
		}

		const rows: DatabaseMessage[] = [];
		const byConv = messages.index('convId');
		const cursors = ids
			? [...new Set(ids)].sort().map((id) => () => byConv.openCursor(id))
			: [() => messages.openCursor()];

		for (const open of cursors) {
			let cursor = await open();

			while (cursor) {
				rows.push(withoutPayloads(cursor.value));
				cursor = await cursor.continue();
			}
		}

		return rows;
	});
}

const loader = { messages: loadMessages };

export class SearchChatsService {
	/** `currentConversationId` is hidden from results unless the model sets include_current */
	static async executeTool(
		args: Record<string, unknown>,
		currentConversationId?: string
	): Promise<ToolExecutionResult> {
		try {
			const params = parseSearchChatsParams(args);
			const conversations = await loadConversations(params.byConvIds);
			const content = await searchChats(conversations, params, loader, currentConversationId);

			return { content, isError: false };
		} catch (err) {
			if (err instanceof SearchChatsError)
				return { content: `Error: ${err.message}`, isError: true };

			throw err;
		}
	}
}
