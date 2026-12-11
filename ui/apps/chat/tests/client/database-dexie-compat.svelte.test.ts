import { MessageRole } from '#lib/enums/index.ts';
import { DatabaseService, openLlamaUiDatabase } from '#lib/services/database.service.ts';
import { copyDeprecatedDatabase } from '#lib/services/migration.service.ts';
import { afterEach, describe, expect, it } from 'vitest';

/**
 * The on-disk layout Dexie 4.4.3 left behind: IndexedDB version = Dexie
 * version * 10, every store keyed by `id` without auto-increment, every index
 * named after its field, neither unique nor multi-entry. Written out here
 * rather than taken from the app's constants, so a change to those that would
 * strand existing data fails these tests.
 */
const DEXIE_STORES: Record<string, string[]> = {
	conversations: ['currNode', 'lastModified', 'name'],
	groups: ['name', 'updatedAt'],
	messages: ['children', 'convId', 'parent', 'role', 'timestamp', 'type']
};
/** Stores each Dexie schema version had, by IndexedDB version. */
const DEXIE_VERSIONS: Record<number, string[]> = {
	10: ['conversations', 'messages'],
	20: ['conversations', 'messages', 'groups']
};
const created: string[] = [];

function dbName(): string {
	const name = `compat-${crypto.randomUUID()}`;

	created.push(name);

	return name;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

/** Creates a database the way the Dexie build did, holding `rows` per store. */
async function createDexieDatabase(
	name: string,
	version: number,
	stores: string[],
	rows: Record<string, object[]>
): Promise<void> {
	const open = indexedDB.open(name, version);

	open.onupgradeneeded = () => {
		for (const store of stores) {
			const os = open.result.createObjectStore(store, { keyPath: 'id' });

			for (const index of DEXIE_STORES[store]) os.createIndex(index, index);
		}
	};

	const db = await request(open);
	const tx = db.transaction(stores, 'readwrite');

	for (const [store, values] of Object.entries(rows)) {
		for (const value of values) tx.objectStore(store).put(value);
	}

	await new Promise<void>((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
	db.close();
}

/** Version and store/index layout of a database, read with plain IndexedDB. */
async function layout(name: string) {
	const db = await request(indexedDB.open(name));
	const names = [...db.objectStoreNames].sort();
	const tx = db.transaction(names);
	const stores = Object.fromEntries(
		names.map((store) => {
			const os = tx.objectStore(store);

			return [
				store,
				{
					autoIncrement: os.autoIncrement,
					indexes: [...os.indexNames].map((index) => {
						const ix = os.index(index);

						return [index, ix.keyPath, ix.unique, ix.multiEntry];
					}),
					keyPath: os.keyPath
				}
			];
		})
	);
	const version = db.version;

	db.close();

	return { stores, version };
}

function conversation(id: string, lastModified: number, extra: object = {}): DatabaseConversation {
	return { currNode: '', id, lastModified, name: id, ...extra };
}

function message(id: string, convId: string, timestamp: number): DatabaseMessage {
	return {
		children: [],
		content: id,
		convId,
		id,
		parent: null,
		role: MessageRole.USER,
		timestamp,
		type: 'text'
	};
}

const ROWS = {
	conversations: [conversation('c1', 100), conversation('c2', 300), conversation('c3', 200)],
	messages: [message('m1', 'c1', 10), message('m2', 'c1', 20), message('m3', 'c2', 30)]
};

async function conversationIds(name: string): Promise<string[]> {
	const db = await openLlamaUiDatabase(name);
	const rows = await db.getAllFromIndex('conversations', 'lastModified');

	db.close();

	return rows.reverse().map((c) => c.id);
}

afterEach(async () => {
	await Promise.all(created.splice(0).map((name) => request(indexedDB.deleteDatabase(name))));

	const conversations = await DatabaseService.getAllConversations();

	await DatabaseService.bulkDeleteConversations(conversations.map((c) => c.id));
});

describe('openLlamaUiDatabase on a database written by Dexie', () => {
	it('reads a version 20 database and leaves its layout as it was', async () => {
		const name = dbName();
		const group = { createdAt: 1, id: 'g1', name: 'Group', updatedAt: 1 };

		await createDexieDatabase(name, 20, DEXIE_VERSIONS[20], { ...ROWS, groups: [group] });

		const before = await layout(name);
		const db = await openLlamaUiDatabase(name);

		expect((await db.getAllFromIndex('messages', 'convId', 'c1')).map((m) => m.id)).toEqual([
			'm1',
			'm2'
		]);
		expect(await db.getAll('groups')).toEqual([group]);
		db.close();
		expect(await conversationIds(name)).toEqual(['c2', 'c3', 'c1']);
		expect(await layout(name)).toEqual(before);
		expect(before.version).toBe(20);
	});

	it('upgrades a version 10 database to 20 with the groups store, keeping its rows', async () => {
		const name = dbName();
		const reference = dbName();

		await createDexieDatabase(name, 10, DEXIE_VERSIONS[10], ROWS);
		expect(await conversationIds(name)).toEqual(['c2', 'c3', 'c1']);

		await createDexieDatabase(reference, 20, DEXIE_VERSIONS[20], {});
		expect(await layout(name)).toEqual(await layout(reference));
	});

	it('opens a database a newer build left at a higher version', async () => {
		const name = dbName();

		await createDexieDatabase(name, 60, DEXIE_VERSIONS[20], ROWS);
		expect(await conversationIds(name)).toEqual(['c2', 'c3', 'c1']);
		expect((await layout(name)).version).toBe(60);
	});

	it('adds missing stores on top of a higher version that lacks them', async () => {
		const name = dbName();

		await createDexieDatabase(name, 60, DEXIE_VERSIONS[10], ROWS);

		const db = await openLlamaUiDatabase(name);

		expect(await db.getAll('groups')).toEqual([]);
		db.close();
		expect((await layout(name)).version).toBe(61);
	});

	it('creates a fresh database in the layout Dexie used', async () => {
		const name = dbName();
		const reference = dbName();

		(await openLlamaUiDatabase(name)).close();
		await createDexieDatabase(reference, 20, DEXIE_VERSIONS[20], {});
		expect(await layout(name)).toEqual(await layout(reference));
	});
});

describe('DatabaseService semantics Dexie provided', () => {
	it('removes a field updated to undefined and ignores updates of missing rows', async () => {
		const { id } = await DatabaseService.createConversation('c', { groupId: 'g', pinned: true });

		await DatabaseService.updateConversation(id, { groupId: undefined, pinned: false });
		await DatabaseService.updateConversation('missing', { name: 'x' });

		const conv = await DatabaseService.getConversation(id);

		expect(conv?.pinned).toBe(false);
		expect('groupId' in (conv ?? {})).toBe(false);
		expect(await DatabaseService.getConversation('missing')).toBeUndefined();
	});

	it('rolls back every write of a transaction that fails', async () => {
		const keyless = { ...message('m', 'c', 1), id: undefined } as unknown as DatabaseMessage;

		await expect(
			DatabaseService.importConversations([
				{ conv: conversation('c', 1), messages: [keyless] } as never
			])
		).rejects.toThrow();

		expect(await DatabaseService.getConversation('c')).toBeUndefined();
	});
});

describe('copyDeprecatedDatabase', () => {
	it('copies the old web UI database into an empty one and keeps the old', async () => {
		const from = dbName();
		const to = dbName();

		await createDexieDatabase(from, 10, DEXIE_VERSIONS[10], ROWS);
		await copyDeprecatedDatabase(from, to);

		expect(await conversationIds(to)).toEqual(['c2', 'c3', 'c1']);
		expect((await layout(from)).version).toBe(10);
		expect((await layout(to)).version).toBe(20);
	});

	it('leaves a database that already has conversations alone', async () => {
		const from = dbName();
		const to = dbName();

		await createDexieDatabase(from, 10, DEXIE_VERSIONS[10], ROWS);
		await createDexieDatabase(to, 20, DEXIE_VERSIONS[20], {
			conversations: [conversation('mine', 1)]
		});
		await copyDeprecatedDatabase(from, to);

		expect(await conversationIds(to)).toEqual(['mine']);
	});

	it('does nothing, and creates no database, when there is no old one', async () => {
		const from = `missing-${crypto.randomUUID()}`;
		const to = dbName();

		await copyDeprecatedDatabase(from, to);

		const names = (await indexedDB.databases()).map((info) => info.name);

		expect(names).not.toContain(from);
		expect(names).not.toContain(to);
	});
});
