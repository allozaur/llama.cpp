import { MessageRole, MessageType } from '@ggml-org/llama-ui/chat/enums/index.ts';
import { DatabaseService } from '@ggml-org/llama-ui/chat/services/database.service.ts';
import type { ExportedSession } from '@ggml-org/llama-ui/chat/types/database.js';
import { afterEach, describe, expect, it } from 'vitest';

function makeSession(id: string): ExportedSession {
	return {
		conv: { currNode: `${id}-msg`, id, lastModified: 0, name: `Chat ${id}` },
		messages: [
			{
				children: [],
				content: `hello from ${id}`,
				convId: id,
				id: `${id}-msg`,
				parent: null,
				role: MessageRole.USER,
				timestamp: 0,
				type: MessageType.TEXT
			}
		]
	} as unknown as ExportedSession;
}

afterEach(async () => {
	const conversations = await DatabaseService.getAllSessions();

	await DatabaseService.bulkDeleteSessions(conversations.map((conv) => conv.id));
});

/**
 * An import leaves a conversation already in the database untouched, so the
 * caller needs to know what was written to report it instead of echoing the
 * selection back at the user.
 */
describe('DatabaseService.importSessions', () => {
	it('reports the conversations it wrote', async () => {
		const { imported, skipped } = await DatabaseService.importSessions([
			makeSession('a'),
			makeSession('b')
		]);

		expect(imported.map((conv) => conv.id)).toEqual(['a', 'b']);
		expect(skipped).toEqual([]);
		expect(await DatabaseService.getSessionMessages('a')).toHaveLength(1);
	});

	it('reports an existing conversation as skipped and leaves it untouched', async () => {
		await DatabaseService.importSessions([makeSession('a')]);
		await DatabaseService.updateSession('a', { title: 'Renamed locally' });

		const { imported, skipped } = await DatabaseService.importSessions([makeSession('a')]);

		expect(imported).toEqual([]);
		expect(skipped.map((conv) => conv.id)).toEqual(['a']);
		expect((await DatabaseService.getSession('a'))?.title).toBe('Renamed locally');
	});

	it('imports the new conversations of a partially known selection', async () => {
		await DatabaseService.importSessions([makeSession('a')]);

		const { imported, skipped } = await DatabaseService.importSessions([
			makeSession('a'),
			makeSession('b')
		]);

		expect(imported.map((conv) => conv.id)).toEqual(['b']);
		expect(skipped.map((conv) => conv.id)).toEqual(['a']);
	});
});
