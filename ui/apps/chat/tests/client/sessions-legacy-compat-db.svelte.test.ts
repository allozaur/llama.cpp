/**
 * Sessions in the store an older build keeps its conversations in, run against a real IndexedDB.
 *
 * An "older build" here is a plain Dexie instance declaring the schema the earlier releases
 * declared, which sees rows without the app's hooks, as those releases do. Both open one database
 * of the test's own, and each must see what the other wrote.
 */

import {
	IDXDB_STORE_SCHEMAS,
	IDXDB_STORES_V1,
	IDXDB_TABLES
} from '@ggml-org/llama-ui/chat/constants/index.ts';
import { LlamaUiDatabase } from '@ggml-org/llama-ui/chat/services/database.service.ts';
import Dexie from 'dexie';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

const DB_NAME = 'LlamaUiSessionsCompatTest';

/** The database as an earlier release opens it: its own schema, no hooks. */
function openOlderBuild(): Dexie {
	const older = new Dexie(DB_NAME);

	older.version(1).stores(IDXDB_STORES_V1);
	older.version(2).stores({ [IDXDB_TABLES.groups]: IDXDB_STORE_SCHEMAS.groups });

	return older;
}

/** A conversation as an earlier release writes it: the label under `name` alone. */
const OLDER_ROW = {
	currNode: 'message-1',
	cwd: '/home/user/project',
	id: 'conv-1',
	lastModified: 1234,
	name: 'Debugging the tokenizer'
};

describe('sessions shared with an older build', () => {
	let app: LlamaUiDatabase;
	let older: Dexie;

	beforeEach(async () => {
		await Dexie.delete(DB_NAME);
		app = new LlamaUiDatabase(DB_NAME);
		older = openOlderBuild();
	});

	afterEach(() => {
		app.close();
		older.close();
	});

	afterAll(async () => {
		await Dexie.delete(DB_NAME);
	});

	it('keeps sessions in the conversations store, at the version older builds open', async () => {
		await app.open();

		expect(app.verno).toBe(2);
		expect(app.tables.map((table) => table.name).sort()).toEqual([
			'conversations',
			'groups',
			'messages'
		]);
	});

	it("reads an older build's conversation as a session titled by its name", async () => {
		await older.table('conversations').add(OLDER_ROW);

		expect(await app[IDXDB_TABLES.sessions].get('conv-1')).toMatchObject({
			cwd: '/home/user/project',
			title: 'Debugging the tokenizer'
		});
	});

	it('titles the sessions of every kind of read, ordered lists and cursors included', async () => {
		await older
			.table('conversations')
			.bulkAdd([OLDER_ROW, { ...OLDER_ROW, id: 'conv-2', lastModified: 5678, name: 'Newer chat' }]);

		const sessions = app[IDXDB_TABLES.sessions];

		expect(
			(await sessions.orderBy('lastModified').reverse().toArray()).map((s) => s.title)
		).toEqual(['Newer chat', 'Debugging the tokenizer']);
		expect((await sessions.bulkGet(['conv-1', 'missing'])).map((s) => s?.title)).toEqual([
			'Debugging the tokenizer',
			undefined
		]);

		const viaCursor: string[] = [];

		await sessions.each((s) => {
			viaCursor.push(s.title);
		});
		expect(viaCursor.sort()).toEqual(['Debugging the tokenizer', 'Newer chat']);
	});

	it('keeps a title changed here when the whole row is saved again', async () => {
		await older.table('conversations').add(OLDER_ROW);

		const session = await app[IDXDB_TABLES.sessions].get('conv-1');

		await app[IDXDB_TABLES.sessions].bulkPut([{ ...session!, title: 'Saved whole' }]);

		expect((await older.table('conversations').get('conv-1')).name).toBe('Saved whole');
		expect((await app[IDXDB_TABLES.sessions].get('conv-1'))?.title).toBe('Saved whole');
	});

	it('writes a new session so an older build reads its name, keeping the fields it does not know', async () => {
		await app[IDXDB_TABLES.sessions].add({
			currNode: null,
			id: 'session-1',
			lastModified: 1,
			summary: 'Fixing the tokenizer',
			title: 'Tokenizer',
			worktree: '/repo/.llama/worktrees/session-1'
		});

		expect(await older.table('conversations').get('session-1')).toMatchObject({
			name: 'Tokenizer',
			summary: 'Fixing the tokenizer',
			worktree: '/repo/.llama/worktrees/session-1'
		});
	});

	it('carries a rename either way', async () => {
		await older.table('conversations').add(OLDER_ROW);

		await app[IDXDB_TABLES.sessions].update('conv-1', { title: 'Renamed here' });
		expect((await older.table('conversations').get('conv-1')).name).toBe('Renamed here');

		// an older build renames by `name` alone: the app reads the newer label
		await older.table('conversations').update('conv-1', { name: 'Renamed there' });
		expect((await app[IDXDB_TABLES.sessions].get('conv-1'))?.title).toBe('Renamed there');
	});

	it('opens a database an older build made, without upgrading it', async () => {
		await older.open();
		await older.table('conversations').add(OLDER_ROW);
		older.close();

		await app.open();

		expect(app.verno).toBe(2);
		expect(await app[IDXDB_TABLES.sessions].count()).toBe(1);
	});
});
