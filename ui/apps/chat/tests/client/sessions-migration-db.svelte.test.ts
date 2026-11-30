/**
 * The conversations-to-sessions rename, run against a real IndexedDB.
 *
 * A database is built at schema version 2 (the `conversations` store, no
 * `sessions` store), filled, and then opened by the app's own Dexie class so
 * the version 3 upgrade does the moving. The database name is the test's own:
 * a copy of the app database at the old version cannot be built inside the
 * shared one another suite has already opened at version 3.
 */

import {
	IDXDB_STORE_SCHEMAS,
	IDXDB_STORES_V1,
	IDXDB_TABLE_LEGACY_CONVERSATIONS,
	IDXDB_TABLES
} from '#lib/constants/index.ts';
import { LlamaUiDatabase } from '#lib/services/database.service.ts';
import Dexie from 'dexie';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

const DB_NAME = 'LlamaUiSessionsMigrationTest';

/** Opens the database at schema version 2 and returns it open for writing. */
async function openLegacyDatabase(): Promise<Dexie> {
	const legacy = new Dexie(DB_NAME);

	legacy.version(1).stores(IDXDB_STORES_V1);
	legacy.version(2).stores({ [IDXDB_TABLES.groups]: IDXDB_STORE_SCHEMAS.groups });
	await legacy.open();

	return legacy;
}

/** A row as version 2 stored it: the label under `name`, no `title` or `summary`. */
function legacyConversation(overrides: Record<string, unknown> = {}) {
	return {
		currNode: 'message-1',
		cwd: '/home/user/project',
		disabledTools: ['exec_shell_command'],
		groupId: 'group-1',
		id: 'conv-1',
		lastModified: 1234,
		name: 'Debugging the tokenizer',
		pinned: true,
		...overrides
	};
}

describe('conversations to sessions migration', () => {
	beforeEach(async () => {
		await Dexie.delete(DB_NAME);
	});

	afterAll(async () => {
		await Dexie.delete(DB_NAME);
	});

	it('moves every conversation into sessions, renaming name to title', async () => {
		const legacy = await openLegacyDatabase();

		await legacy
			.table(IDXDB_TABLE_LEGACY_CONVERSATIONS)
			.bulkAdd([legacyConversation(), legacyConversation({ id: 'conv-2', name: 'Trip prep' })]);
		await legacy.table(IDXDB_TABLES.messages).add({
			content: 'why does the tokenizer split this?',
			convId: 'conv-1',
			id: 'message-1',
			parent: null,
			role: 'user',
			timestamp: 1200,
			type: 'text'
		});
		legacy.close();

		const db = new LlamaUiDatabase(DB_NAME);
		const sessions = await db[IDXDB_TABLES.sessions].orderBy('id').toArray();

		expect(sessions.map((session) => session.id)).toEqual(['conv-1', 'conv-2']);
		expect(sessions[0]).toMatchObject({
			currNode: 'message-1',
			cwd: '/home/user/project',
			disabledTools: ['exec_shell_command'],
			groupId: 'group-1',
			lastModified: 1234,
			pinned: true,
			title: 'Debugging the tokenizer'
		});
		expect(sessions[1]?.title).toBe('Trip prep');
		// the old field is gone rather than shadowing the new one
		expect(sessions[0]).not.toHaveProperty('name');
		// nothing has summarised these yet
		expect(sessions[0]).not.toHaveProperty('summary');
		// messages keep their conversation key untouched
		expect(await db[IDXDB_TABLES.messages].get('message-1')).toMatchObject({ convId: 'conv-1' });

		db.close();
	});

	it('leaves the legacy store in place so a downgrade still reads its data', async () => {
		const legacy = await openLegacyDatabase();
		const row = legacyConversation();

		await legacy.table(IDXDB_TABLE_LEGACY_CONVERSATIONS).add(row);
		legacy.close();

		const db = new LlamaUiDatabase(DB_NAME);

		await db[IDXDB_TABLES.sessions].count();

		// still a store of the database, still holding the row exactly as written
		expect(db.tables.map((table) => table.name)).toContain(IDXDB_TABLE_LEGACY_CONVERSATIONS);
		expect(await db.table(IDXDB_TABLE_LEGACY_CONVERSATIONS).toArray()).toEqual([row]);

		db.close();
	});

	it('opens a database with no conversations of its own empty', async () => {
		const db = new LlamaUiDatabase(DB_NAME);

		expect(await db[IDXDB_TABLES.sessions].count()).toBe(0);

		await db[IDXDB_TABLES.sessions].add({
			currNode: null,
			id: 'fresh',
			lastModified: 1,
			title: 'Started after the rename'
		});

		expect(await db[IDXDB_TABLES.sessions].count()).toBe(1);

		db.close();
	});
});
