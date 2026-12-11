/**
 * DatabaseService - IndexedDB persistence for conversations, messages and groups
 *
 * Thin idb layer over the conversations/messages/groups stores: CRUD, tree
 * navigation (descendants, reparenting) and cascading deletes. No reactive
 * state; consumed by conversationsStore, groupsStore and the chat flows.
 *
 * The database keeps the layout Dexie created (see IDXDB_STORE_INDEXES), so
 * data written by earlier builds opens unchanged.
 */

import {
	IDXDB_KEY_PATH,
	IDXDB_STORE_INDEXES,
	IDXDB_TABLES,
	IDXDB_VERSION,
	STORAGE_APP_NAME
} from '#lib/constants/index.ts';
import { MessageRole } from '#lib/enums/index.ts';
import type { McpServerOverride } from '#lib/types/database.js';
import type { ExportedConversation } from '#lib/types/database.js';
import type { Group } from '#lib/types/groups.js';
import { filterByLeafNodeId, findDescendantMessages, uuid } from '#lib/utils/index.ts';
import {
	type DBSchema,
	type IDBPDatabase,
	type IDBPObjectStore,
	type IDBPTransaction,
	openDB,
	type StoreNames
} from 'idb';

interface LlamaUiSchema extends DBSchema {
	[IDXDB_TABLES.conversations]: {
		indexes: { lastModified: number };
		key: string;
		value: DatabaseConversation;
	};
	[IDXDB_TABLES.groups]: { indexes: { name: string }; key: string; value: Group };
	[IDXDB_TABLES.messages]: {
		indexes: { convId: string; timestamp: number };
		key: string;
		value: DatabaseMessage;
	};
}

type StoreName = StoreNames<LlamaUiSchema>;
type LlamaUiDb = IDBPDatabase<LlamaUiSchema>;
/** Typed as read-write so writes type-check; read-only transactions only read. */
type Tx = IDBPTransaction<LlamaUiSchema, StoreName[], 'readwrite'>;
type ReadOnlyStoreName = typeof IDXDB_TABLES.conversations | typeof IDXDB_TABLES.messages;

/** Stores handed to {@link DatabaseService.readOnly}, bound to one readonly transaction */
export type ReadOnlyStores = {
	[K in ReadOnlyStoreName]: IDBPObjectStore<LlamaUiSchema, ReadOnlyStoreName[], K, 'readonly'>;
};

const STORE_NAMES = Object.values(IDXDB_TABLES);
const READ_ONLY_STORES: ReadOnlyStoreName[] = [IDXDB_TABLES.conversations, IDXDB_TABLES.messages];

/** Creates whatever stores and indexes the database lacks; existing rows are left as they are. */
function applySchema(
	db: IDBPDatabase<unknown>,
	tx: IDBPTransaction<unknown, string[], 'versionchange'>
) {
	for (const name of STORE_NAMES) {
		const store = db.objectStoreNames.contains(name)
			? tx.objectStore(name)
			: db.createObjectStore(name, { keyPath: IDXDB_KEY_PATH });

		for (const index of IDXDB_STORE_INDEXES[name] as readonly string[]) {
			if (!store.indexNames.contains(index)) store.createIndex(index, index);
		}
	}
}

function hasSchema(db: LlamaUiDb): boolean {
	if (!STORE_NAMES.every((name) => db.objectStoreNames.contains(name))) return false;

	// index names are not part of the typed schema, so read them off an untyped transaction
	const tx = db.transaction(STORE_NAMES) as unknown as IDBPTransaction<
		unknown,
		string[],
		'readonly'
	>;

	return STORE_NAMES.every((name) =>
		(IDXDB_STORE_INDEXES[name] as readonly string[]).every((index) =>
			tx.objectStore(name).indexNames.contains(index)
		)
	);
}

function openAt(
	name: string,
	version: number | undefined,
	onClose: () => void
): Promise<LlamaUiDb> {
	return openDB<LlamaUiSchema>(name, version, {
		// another tab wants to upgrade the schema: step aside, the next call reopens
		blocking(_current, _blocked, event) {
			(event.target as IDBDatabase).close();
			onClose();
		},
		terminated: onClose,
		upgrade(db, _oldVersion, _newVersion, tx) {
			applySchema(
				db as unknown as IDBPDatabase<unknown>,
				tx as unknown as IDBPTransaction<unknown, string[], 'versionchange'>
			);
		}
	});
}

/**
 * Opens the app database at IDXDB_VERSION, creating or upgrading its stores.
 * A database a newer build left at a higher version opens as it is, and gets
 * a version of its own on top should it lack any store or index.
 *
 * @param name - Database name, the app's own unless a test picks another
 * @param onClose - Called when the connection closes for another tab's upgrade
 */
export async function openLlamaUiDatabase(
	name: string = STORAGE_APP_NAME,
	onClose: () => void = () => {}
): Promise<LlamaUiDb> {
	let db: LlamaUiDb;

	try {
		db = await openAt(name, IDXDB_VERSION, onClose);
	} catch (error) {
		if ((error as DOMException | null)?.name !== 'VersionError') throw error;

		db = await openAt(name, undefined, onClose);
	}

	if (hasSchema(db)) return db;

	const version = db.version + 1;

	db.close();

	return await openAt(name, version, onClose);
}

let dbPromise: Promise<LlamaUiDb> | null = null;

function getDb(): Promise<LlamaUiDb> {
	dbPromise ??= openLlamaUiDatabase(STORAGE_APP_NAME, () => {
		dbPromise = null;
	}).catch((error) => {
		dbPromise = null;

		throw error;
	});

	return dbPromise;
}

/**
 * Runs `body` in one transaction over `stores`. A throw aborts it, so none of
 * its writes land. `body` must await only requests of `tx`, else the
 * transaction commits early.
 */
async function inTransaction<T>(
	stores: StoreName[],
	mode: IDBTransactionMode,
	body: (tx: Tx) => Promise<T>
): Promise<T> {
	const tx = (await getDb()).transaction(stores, mode) as Tx;

	try {
		const result = await body(tx);

		await tx.done;

		return result;
	} catch (error) {
		try {
			tx.abort();
		} catch {
			// already committed or aborted by the failed request
		}

		tx.done.catch(() => {});

		throw error;
	}
}

/** Dexie-style shallow merge: an `undefined` value removes the field. */
function merge<T extends object>(row: T, updates: Partial<T>): T {
	const next = { ...row } as Record<string, unknown>;

	for (const [key, value] of Object.entries(updates)) {
		if (value === undefined) delete next[key];
		else next[key] = value;
	}

	return next as T;
}

/** Merges `updates` into the row `id` of `store`; a missing row is left alone. */
async function updateRow<S extends StoreName>(
	tx: Tx,
	store: S,
	id: string,
	updates: Partial<LlamaUiSchema[S]['value']>
): Promise<void> {
	const table = tx.objectStore(store);
	const row = await table.get(id);

	if (row) await table.put(merge(row, updates) as never);
}

async function deleteMessagesOf(tx: Tx, convIds: string[]): Promise<void> {
	const messages = tx.objectStore(IDXDB_TABLES.messages);

	for (const convId of new Set(convIds)) {
		const ids = await messages.index('convId').getAllKeys(convId);

		await Promise.all(ids.map((id) => messages.delete(id)));
	}
}

async function forksOf(tx: Tx, parentId: string): Promise<DatabaseConversation[]> {
	const conversations = await tx.objectStore(IDXDB_TABLES.conversations).getAll();

	return conversations.filter((c) => c.forkedFromConversationId === parentId);
}

export class DatabaseService {
	/**
	 * Deletes multiple conversations in a single transaction. Each deleted
	 * conversation has its direct children reparented to the nearest surviving
	 * ancestor (or promoted to top-level). Children also in `ids` are dropped
	 * entirely rather than reparented.
	 *
	 * @param ids - Conversation IDs to delete
	 */
	static async bulkDeleteConversations(ids: string[]): Promise<void> {
		const cleanIds = ids.filter((id): id is string => typeof id === 'string' && id.length > 0);

		if (cleanIds.length === 0) return;

		const idSet = new Set(cleanIds);

		await inTransaction(
			[IDXDB_TABLES.conversations, IDXDB_TABLES.messages],
			'readwrite',
			async (tx) => {
				const conversations = tx.objectStore(IDXDB_TABLES.conversations);
				// Pre-load each to-delete conversation so the per-id reparent
				// walk-up doesn't ping-pong the same ancestry chain.
				const prefetched = new Map<string, DatabaseConversation>();

				let frontier = [...cleanIds];

				const requested = new Set<string>(frontier);

				while (frontier.length > 0) {
					const fetched = await Promise.all(frontier.map((id) => conversations.get(id)));

					frontier = [];
					for (let i = 0; i < fetched.length; i++) {
						const conv = fetched[i];

						if (!conv || !conv.id) continue;

						prefetched.set(conv.id, conv);
						const ancestor = conv.forkedFromConversationId;

						if (ancestor && !prefetched.has(ancestor) && !requested.has(ancestor)) {
							frontier.push(ancestor);
							requested.add(ancestor);
						}
					}
				}

				for (const id of cleanIds) {
					await this.reparentDirectChildren(tx, id, idSet, prefetched);
				}

				await Promise.all(cleanIds.map((id) => conversations.delete(id)));
				await deleteMessagesOf(tx, cleanIds);
			}
		);
	}

	/**
	 * Sets the archived state of each conversation in `ids` inside a single
	 * transaction, filing them away or bringing them back. A chat's pin and
	 * group are kept as they are, so restoring one puts it back where it was.
	 *
	 * @param ids - Conversation IDs to set
	 * @param archived - True to file them away, false to bring them back
	 */
	static async bulkSetConversationsArchived(ids: string[], archived: boolean): Promise<void> {
		const cleanIds = ids.filter((id): id is string => typeof id === 'string' && id.length > 0);

		if (cleanIds.length === 0) return;

		await inTransaction([IDXDB_TABLES.conversations], 'readwrite', async (tx) => {
			const conversations = tx.objectStore(IDXDB_TABLES.conversations);
			const convs: (DatabaseConversation | undefined)[] = await Promise.all(
				cleanIds.map((id) => conversations.get(id))
			);
			const updates = convs
				.filter((conv): conv is DatabaseConversation => !!conv)
				.map((conv) => ({ ...conv, archived }));

			await Promise.all(updates.map((conv) => conversations.put(conv)));
		});
	}

	/**
	 * Toggles the pinned status of each conversation in `ids` inside a single
	 * transaction. Treats `pinned === undefined` as `false`, matching the
	 * semantics of {@link toggleConversationPin} where `!undefined` evaluates
	 * to `true`. Returns the resulting pinned state for every id that was
	 * updated; missing ids are omitted from the map.
	 *
	 * @param ids - Conversation IDs to toggle
	 * @returns Map of id -> new pinned state
	 */
	static async bulkToggleConversationPins(ids: string[]): Promise<Map<string, boolean>> {
		const cleanIds = ids.filter((id): id is string => typeof id === 'string' && id.length > 0);
		const result = new Map<string, boolean>();

		if (cleanIds.length === 0) return result;

		await inTransaction([IDXDB_TABLES.conversations], 'readwrite', async (tx) => {
			const conversations = tx.objectStore(IDXDB_TABLES.conversations);
			const convs: (DatabaseConversation | undefined)[] = await Promise.all(
				cleanIds.map((id) => conversations.get(id))
			);
			const updates: DatabaseConversation[] = [];

			for (let i = 0; i < cleanIds.length; i++) {
				const conv = convs[i];

				if (!conv) continue;

				const newPinned = !conv.pinned;
				const updated: DatabaseConversation = { ...conv, pinned: newPinned };

				// a pinned chat shows under Pinned, which files no archived chat away
				if (newPinned) delete updated.archived;

				updates.push(updated);
				result.set(cleanIds[i], newPinned);
			}

			await Promise.all(updates.map((conv) => conversations.put(conv)));
		});

		return result;
	}

	/**
	 * Creates a new conversation.
	 *
	 * @param name - Name of the conversation
	 * @param fields - Optional extra fields (e.g. reasoningEffort)
	 * @returns The created conversation
	 */
	static async createConversation(
		name: string,
		fields?: Partial<Omit<DatabaseConversation, 'id' | 'name' | 'lastModified'>>
	): Promise<DatabaseConversation> {
		const conversation: DatabaseConversation = {
			currNode: '',
			id: uuid(),
			lastModified: Date.now(),
			name,
			...fields
		};

		await (await getDb()).add(IDXDB_TABLES.conversations, conversation);

		return conversation;
	}

	/**
	 * Creates a new group.
	 *
	 * @returns The created group
	 */
	static async createGroup(group: Group): Promise<Group> {
		await (await getDb()).add(IDXDB_TABLES.groups, group);

		return group;
	}

	/**
	 * Creates a new message branch by adding a message and updating parent/child relationships.
	 * Also updates the conversation's currNode to point to the new message.
	 *
	 * @param message - Message to add (without id)
	 * @param parentId - Parent message ID to attach to
	 * @returns The created message
	 */
	static async createMessageBranch(
		message: Omit<DatabaseMessage, 'id'>,
		parentId: string | null
	): Promise<DatabaseMessage> {
		return await inTransaction(
			[IDXDB_TABLES.conversations, IDXDB_TABLES.messages],
			'readwrite',
			async (tx) => {
				const messages = tx.objectStore(IDXDB_TABLES.messages);

				// Handle null parent (root message case)
				if (parentId !== null) {
					const parentMessage = await messages.get(parentId);

					if (!parentMessage) {
						throw new Error(`Parent message ${parentId} not found`);
					}
				}

				const newMessage: DatabaseMessage = {
					...message,
					children: [],
					id: uuid(),
					parent: parentId,
					toolCalls: message.toolCalls ?? ''
				};

				await messages.add(newMessage);

				// Update parent's children array if parent exists
				if (parentId !== null) {
					await this.addChildToParent(tx, parentId, newMessage.id);
				}

				await updateRow(tx, IDXDB_TABLES.conversations, message.convId, {
					currNode: newMessage.id
				});

				return newMessage;
			}
		);
	}

	/**
	 * Creates a root message for a new conversation.
	 * Root messages are not displayed but serve as the tree root for branching.
	 *
	 * @param convId - Conversation ID
	 * @returns The created root message
	 */
	static async createRootMessage(convId: string): Promise<string> {
		const rootMessage: DatabaseMessage = {
			children: [],
			content: '',
			convId,
			id: uuid(),
			parent: null,
			role: MessageRole.SYSTEM,
			timestamp: Date.now(),
			toolCalls: '',
			type: 'root'
		};

		await (await getDb()).add(IDXDB_TABLES.messages, rootMessage);

		return rootMessage.id;
	}

	/**
	 * Creates a system prompt message for a conversation.
	 *
	 * @param convId - Conversation ID
	 * @param systemPrompt - The system prompt content (must be non-empty)
	 * @param parentId - Parent message ID (typically the root message)
	 * @returns The created system message
	 * @throws Error if systemPrompt is empty or the parent message does not exist
	 */
	static async createSystemMessage(
		convId: string,
		systemPrompt: string,
		parentId: string
	): Promise<DatabaseMessage> {
		const trimmedPrompt = systemPrompt.trim();

		if (!trimmedPrompt) {
			throw new Error('Cannot create system message with empty content');
		}

		return await inTransaction([IDXDB_TABLES.messages], 'readwrite', async (tx) => {
			const messages = tx.objectStore(IDXDB_TABLES.messages);
			const parentMessage = await messages.get(parentId);

			if (!parentMessage) {
				throw new Error(`Parent message ${parentId} not found`);
			}

			const systemMessage: DatabaseMessage = {
				children: [],
				content: trimmedPrompt,
				convId,
				id: uuid(),
				parent: parentId,
				role: MessageRole.SYSTEM,
				timestamp: Date.now(),
				type: MessageRole.SYSTEM
			};

			await messages.add(systemMessage);
			await this.addChildToParent(tx, parentId, systemMessage.id);

			return systemMessage;
		});
	}

	/**
	 * Deletes a conversation and all its messages.
	 *
	 * @param id - Conversation ID
	 */
	static async deleteConversation(
		id: string,
		options?: { deleteWithForks?: boolean }
	): Promise<void> {
		await inTransaction(
			[IDXDB_TABLES.conversations, IDXDB_TABLES.messages],
			'readwrite',
			async (tx) => {
				const conversations = tx.objectStore(IDXDB_TABLES.conversations);

				if (options?.deleteWithForks) {
					// Recursively collect all descendant IDs
					const idsToDelete: string[] = [];
					const queue = [id];

					while (queue.length > 0) {
						const parentId = queue.pop()!;
						const children = await forksOf(tx, parentId);

						for (const child of children) {
							idsToDelete.push(child.id);
							queue.push(child.id);
						}
					}

					for (const forkId of idsToDelete) {
						await conversations.delete(forkId);
						await deleteMessagesOf(tx, [forkId]);
					}
				} else {
					await this.reparentDirectChildren(tx, id);
				}

				await conversations.delete(id);
				await deleteMessagesOf(tx, [id]);
			}
		);
	}

	/**
	 * Deletes a group. Its conversations stay, out of any group.
	 *
	 * @param id - Group ID
	 */
	static async deleteGroup(id: string): Promise<void> {
		await inTransaction(
			[IDXDB_TABLES.groups, IDXDB_TABLES.conversations],
			'readwrite',
			async (tx) => {
				const conversations = tx.objectStore(IDXDB_TABLES.conversations);

				await tx.objectStore(IDXDB_TABLES.groups).delete(id);

				const members = (await conversations.getAll()).filter(
					(conversation) => conversation.groupId === id
				);

				await Promise.all(
					members.map((conversation) => {
						delete conversation.groupId;

						return conversations.put(conversation);
					})
				);
			}
		);
	}

	/**
	 * Deletes a message and removes it from its parent's children array.
	 *
	 * @param messageId - ID of the message to delete
	 */
	static async deleteMessage(messageId: string): Promise<void> {
		await inTransaction([IDXDB_TABLES.messages], 'readwrite', async (tx) => {
			const messages = tx.objectStore(IDXDB_TABLES.messages);
			const message = await messages.get(messageId);

			if (!message) return;

			await this.removeChildFromParent(tx, messageId);

			await messages.delete(messageId);
		});
	}

	/**
	 * Deletes a message and all its descendant messages (cascading deletion).
	 * This removes the entire branch starting from the specified message.
	 *
	 * @param conversationId - ID of the conversation containing the message
	 * @param messageId - ID of the root message to delete (along with all descendants)
	 * @returns Array of all deleted message IDs
	 */
	static async deleteMessageCascading(
		conversationId: string,
		messageId: string
	): Promise<string[]> {
		return await inTransaction([IDXDB_TABLES.messages], 'readwrite', async (tx) => {
			const messages = tx.objectStore(IDXDB_TABLES.messages);
			// Get all messages in the conversation to find descendants
			const allMessages = await messages.index('convId').getAll(conversationId);
			const descendants = findDescendantMessages(allMessages, messageId);
			const allToDelete = [messageId, ...descendants];

			await this.removeChildFromParent(tx, messageId);

			// Delete all messages in the branch
			await Promise.all(allToDelete.map((id) => messages.delete(id)));

			return allToDelete;
		});
	}

	/**
	 * Forks a conversation at a specific message, creating a new conversation
	 * containing all messages from the root up to (and including) the target message.
	 *
	 * @param sourceConvId - The source conversation ID
	 * @param atMessageId - The message ID to fork at (the new conversation ends here)
	 * @param options - Fork options (name and whether to include attachments)
	 * @returns The newly created conversation
	 */
	static async forkConversation(
		sourceConvId: string,
		atMessageId: string,
		options: { name: string; includeAttachments: boolean }
	): Promise<DatabaseConversation> {
		return await inTransaction(
			[IDXDB_TABLES.conversations, IDXDB_TABLES.messages],
			'readwrite',
			async (tx) => {
				const conversations = tx.objectStore(IDXDB_TABLES.conversations);
				const messages = tx.objectStore(IDXDB_TABLES.messages);
				const sourceConv = await conversations.get(sourceConvId);

				if (!sourceConv) {
					throw new Error(`Source conversation ${sourceConvId} not found`);
				}

				const allMessages = await messages.index('convId').getAll(sourceConvId);
				const pathMessages = filterByLeafNodeId(
					allMessages,
					atMessageId,
					true
				) as DatabaseMessage[];

				if (pathMessages.length === 0) {
					throw new Error(`Could not resolve message path to ${atMessageId}`);
				}

				const idMap = new Map<string, string>();

				for (const msg of pathMessages) {
					idMap.set(msg.id, uuid());
				}

				const newConvId = uuid();
				const clonedMessages: DatabaseMessage[] = pathMessages.map((msg) => {
					const newId = idMap.get(msg.id)!;
					const newParent = msg.parent ? (idMap.get(msg.parent) ?? null) : null;
					const newChildren = msg.children
						.filter((childId: string) => idMap.has(childId))
						.map((childId: string) => idMap.get(childId)!);

					return {
						...msg,
						children: newChildren,
						convId: newConvId,
						extra: options.includeAttachments ? msg.extra : undefined,
						id: newId,
						parent: newParent
					};
				});
				const lastClonedMessage = clonedMessages[clonedMessages.length - 1];
				const newConv: DatabaseConversation = {
					currNode: lastClonedMessage.id,
					cwd: sourceConv.cwd,
					disabledToolCategories: sourceConv.disabledToolCategories
						? [...sourceConv.disabledToolCategories]
						: undefined,
					disabledTools: sourceConv.disabledTools ? [...sourceConv.disabledTools] : undefined,
					forkedFromConversationId: sourceConvId,
					groupId: sourceConv.groupId,
					id: newConvId,
					lastModified: Date.now(),
					mcpServerOverrides: sourceConv.mcpServerOverrides
						? sourceConv.mcpServerOverrides.map((o: McpServerOverride) => ({
								enabled: o.enabled,
								serverId: o.serverId
							}))
						: undefined,
					name: options.name
				};

				await conversations.add(newConv);
				await Promise.all(clonedMessages.map((msg) => messages.add(msg)));

				return newConv;
			}
		);
	}

	/**
	 * Gets all conversations, sorted by last modified time (newest first).
	 *
	 * @returns Array of conversations
	 */
	static async getAllConversations(): Promise<DatabaseConversation[]> {
		const ascending = await (
			await getDb()
		).getAllFromIndex(IDXDB_TABLES.conversations, 'lastModified');

		return ascending.reverse();
	}

	/**
	 * Gets all groups, newest first by creation, the order new ones join the
	 * loaded list in, so a rename does not move a group on the next load.
	 *
	 * @returns Array of groups
	 */
	static async getAllGroups(): Promise<Group[]> {
		const groups = await (await getDb()).getAll(IDXDB_TABLES.groups);

		return groups.sort((a, b) => b.createdAt - a.createdAt);
	}

	/**
	 * Gets a conversation by ID.
	 *
	 * @param id - Conversation ID
	 * @returns The conversation if found, otherwise undefined
	 */
	static async getConversation(id: string): Promise<DatabaseConversation | undefined> {
		return await (await getDb()).get(IDXDB_TABLES.conversations, id);
	}

	/**
	 * Gets all messages in a conversation, sorted by timestamp (oldest first).
	 *
	 * @param convId - Conversation ID
	 * @returns Array of messages in the conversation
	 */
	static async getConversationMessages(convId: string): Promise<DatabaseMessage[]> {
		const messages = await (await getDb()).getAllFromIndex(IDXDB_TABLES.messages, 'convId', convId);

		return messages.sort((a, b) => a.timestamp - b.timestamp);
	}

	/**
	 * Loads multiple conversations with all of their messages in two bulk
	 * reads. Missing conversations are silently omitted from the result.
	 *
	 * @param convIds - Conversation IDs to load
	 * @returns Map of id -> { conv, messages }. Messages are sorted ascending by timestamp.
	 */
	static async getConversationsWithMessages(
		convIds: string[]
	): Promise<Map<string, ExportedConversation>> {
		const result = new Map<string, ExportedConversation>();
		const cleanIds = convIds.filter((id): id is string => typeof id === 'string' && id.length > 0);

		if (cleanIds.length === 0) return result;

		const [convs, allMessages] = await inTransaction(
			[IDXDB_TABLES.conversations, IDXDB_TABLES.messages],
			'readonly',
			async (tx) => {
				const conversations = tx.objectStore(IDXDB_TABLES.conversations);
				const byConv = tx.objectStore(IDXDB_TABLES.messages).index('convId');

				return await Promise.all([
					Promise.all(cleanIds.map((id) => conversations.get(id))),
					Promise.all([...new Set(cleanIds)].map((id) => byConv.getAll(id))).then((m) => m.flat())
				]);
			}
		);
		const messagesByConv = new Map<string, DatabaseMessage[]>();

		for (const msg of allMessages) {
			const bucket = messagesByConv.get(msg.convId);

			if (bucket) bucket.push(msg);
			else messagesByConv.set(msg.convId, [msg]);
		}

		for (let i = 0; i < cleanIds.length; i++) {
			const conv = convs[i];

			if (!conv) continue;

			const messages = (messagesByConv.get(conv.id) ?? []).sort(
				(a, b) => a.timestamp - b.timestamp
			);

			result.set(conv.id, { conv, messages });
		}

		return result;
	}

	/**
	 * Gets the messages written at or after `timestamp`, in any conversation.
	 *
	 * @param timestamp - Epoch ms
	 * @returns Messages, oldest first
	 */
	static async getMessagesSince(timestamp: number): Promise<DatabaseMessage[]> {
		return await (
			await getDb()
		).getAllFromIndex(IDXDB_TABLES.messages, 'timestamp', IDBKeyRange.lowerBound(timestamp));
	}

	/**
	 * Imports multiple conversations and their messages.
	 * Skips conversations that already exist.
	 *
	 * @param data - Array of { conv, messages } objects
	 * @returns The conversations written to the database and the ones skipped
	 */
	static async importConversations(
		data: ExportedConversation[]
	): Promise<{ imported: DatabaseConversation[]; skipped: DatabaseConversation[] }> {
		const imported: DatabaseConversation[] = [];
		const skipped: DatabaseConversation[] = [];

		return await inTransaction(
			[IDXDB_TABLES.conversations, IDXDB_TABLES.groups, IDXDB_TABLES.messages],
			'readwrite',
			async (tx) => {
				const conversations = tx.objectStore(IDXDB_TABLES.conversations);
				const messageStore = tx.objectStore(IDXDB_TABLES.messages);

				for (const item of data) {
					const { messages } = item;
					const existing = await conversations.get(item.conv.id);

					if (existing) {
						skipped.push(item.conv);

						continue;
					}

					const conv = { ...item.conv };
					const groupId = await DatabaseService.importGroup(tx, item);

					if (groupId) conv.groupId = groupId;
					else delete conv.groupId;

					await conversations.add(conv);
					for (const msg of messages) {
						await messageStore.put(msg);
					}

					imported.push(conv);
				}

				return { imported, skipped };
			}
		);
	}

	/** Run `fn` in a readonly transaction over conversations and messages. `fn` must await only requests of these stores, else the transaction commits early */
	static async readOnly<T>(fn: (stores: ReadOnlyStores) => Promise<T>): Promise<T> {
		return await inTransaction(READ_ONLY_STORES, 'readonly', (tx) =>
			fn({
				[IDXDB_TABLES.conversations]: tx.objectStore(IDXDB_TABLES.conversations),
				[IDXDB_TABLES.messages]: tx.objectStore(IDXDB_TABLES.messages)
			} as unknown as ReadOnlyStores)
		);
	}

	/**
	 * Puts conversations into a group, or out of any group when `groupId` is null.
	 * A conversation that joins a group is unpinned and no longer archived, since a
	 * group section shows neither.
	 *
	 * @param ids - Conversation IDs
	 * @param groupId - Target group, null to take them out of their group
	 */
	static async setConversationsGroup(ids: string[], groupId: string | null): Promise<void> {
		await inTransaction([IDXDB_TABLES.conversations], 'readwrite', async (tx) => {
			const conversations = tx.objectStore(IDXDB_TABLES.conversations);
			const found: (DatabaseConversation | undefined)[] = await Promise.all(
				[...new Set(ids)].map((id) => conversations.get(id))
			);

			await Promise.all(
				found
					.filter((conversation): conversation is DatabaseConversation => !!conversation)
					.map((conversation) => {
						if (groupId) {
							conversation.groupId = groupId;

							if (conversation.pinned) conversation.pinned = false;

							if (conversation.archived) conversation.archived = false;
						} else {
							delete conversation.groupId;
						}

						return conversations.put(conversation);
					})
			);
		});
	}

	/**
	 * Toggles the pinned status of a conversation.
	 *
	 * @param id - Conversation ID
	 * @returns The new pinned status
	 */
	static async toggleConversationPin(id: string): Promise<boolean> {
		const conversation = await this.getConversation(id);

		if (!conversation) {
			throw new Error(`Conversation ${id} not found`);
		}

		const newPinnedState = !conversation.pinned;

		await this.updateConversation(id, { pinned: newPinnedState });

		return newPinnedState;
	}

	/**
	 * Updates a conversation. `lastModified` is never stamped implicitly;
	 * pass it in `updates` to bump the conversation in recency ordering.
	 *
	 * @param id - Conversation ID
	 * @param updates - Partial updates to apply
	 * @returns Promise that resolves when the conversation is updated
	 */
	static async updateConversation(
		id: string,
		updates: Partial<Omit<DatabaseConversation, 'id'>>
	): Promise<void> {
		await inTransaction([IDXDB_TABLES.conversations], 'readwrite', (tx) =>
			updateRow(tx, IDXDB_TABLES.conversations, id, updates)
		);
	}

	/**
	 * Updates the conversation's current node (active branch).
	 * This determines which conversation path is currently being viewed.
	 *
	 * @param convId - Conversation ID
	 * @param nodeId - Message ID to set as current node
	 */
	static async updateCurrentNode(convId: string, nodeId: string): Promise<void> {
		await this.updateConversation(convId, {
			currNode: nodeId
		});
	}

	/**
	 * Updates a group. `updatedAt` is never stamped implicitly; pass it in
	 * `updates` to bump the group in recency ordering.
	 *
	 * @param id - Group ID
	 * @param updates - Partial group data to update
	 */
	static async updateGroup(id: string, updates: Partial<Omit<Group, 'id'>>): Promise<void> {
		await inTransaction([IDXDB_TABLES.groups], 'readwrite', (tx) =>
			updateRow(tx, IDXDB_TABLES.groups, id, updates)
		);
	}

	/**
	 * Updates a message.
	 *
	 * @param id - Message ID
	 * @param updates - Partial updates to apply
	 * @returns Promise that resolves when the message is updated
	 */
	static async updateMessage(
		id: string,
		updates: Partial<Omit<DatabaseMessage, 'id'>>
	): Promise<void> {
		await inTransaction([IDXDB_TABLES.messages], 'readwrite', (tx) =>
			updateRow(tx, IDXDB_TABLES.messages, id, updates)
		);
	}

	/**
	 * Appends a child id to a parent message's children array.
	 */
	private static async addChildToParent(tx: Tx, parentId: string, childId: string): Promise<void> {
		const parent = await tx.objectStore(IDXDB_TABLES.messages).get(parentId);

		if (!parent) return;

		await updateRow(tx, IDXDB_TABLES.messages, parentId, {
			children: [...parent.children, childId]
		});
	}

	/**
	 * Finds the group an imported conversation goes into: the group of the same
	 * id, else one of the same name, else a new one named after the file's. A
	 * conversation whose group the file does not carry keeps it only if it exists.
	 * Runs inside the import transaction.
	 *
	 * @returns The group id, or undefined for none
	 */
	private static async importGroup(
		tx: Tx,
		item: ExportedConversation
	): Promise<string | undefined> {
		const groups = tx.objectStore(IDXDB_TABLES.groups);

		if (!item.group) {
			const { groupId } = item.conv;

			return groupId && (await groups.get(groupId)) ? groupId : undefined;
		}

		const { id, name } = item.group;

		if (await groups.get(id)) return id;

		const sameName = await groups.index('name').get(name);

		if (sameName) return sameName.id;

		const now = Date.now();

		await groups.add({ createdAt: now, id, name, updatedAt: now });

		return id;
	}

	/**
	 * Removes a child id from its parent message's children array.
	 */
	private static async removeChildFromParent(tx: Tx, messageId: string): Promise<void> {
		const messages = tx.objectStore(IDXDB_TABLES.messages);
		const message = await messages.get(messageId);

		if (!message?.parent) return;

		const parent = await messages.get(message.parent);

		if (!parent) return;

		parent.children = parent.children.filter((childId: string) => childId !== messageId);
		await messages.put(parent);
	}

	/**
	 * Reparents direct children of `parentId` to the nearest surviving
	 * ancestor (or promotes them to top-level when the immediate parent was
	 * top-level). Walking skips any ancestor listed in `excludeIds`, since
	 * those will be deleted in the same batch — leaving a grandchild pointing
	 * at an `excludeIds` entry would orphan it. Children whose own id is in
	 * `excludeIds` are dropped from the updates (the bulk-delete pass will
	 * remove them). `prefetched` may carry a pre-fetched ancestor map to
	 * avoid repeat reads inside a bulk transaction.
	 */
	private static async reparentDirectChildren(
		tx: Tx,
		parentId: string,
		excludeIds: ReadonlySet<string> = new Set(),
		prefetched?: ReadonlyMap<string, DatabaseConversation>
	): Promise<void> {
		const conversations = tx.objectStore(IDXDB_TABLES.conversations);
		const conv = prefetched?.get(parentId) ?? (await conversations.get(parentId));

		if (!conv) return;

		let newParent = conv.forkedFromConversationId;

		const visited = new Set<string>([parentId]);

		while (newParent && excludeIds.has(newParent)) {
			if (visited.has(newParent)) {
				newParent = undefined;

				break;
			}

			visited.add(newParent);
			const next = prefetched?.get(newParent) ?? (await conversations.get(newParent));

			if (!next) {
				newParent = undefined;

				break;
			}

			newParent = next.forkedFromConversationId;
		}

		const directChildren = await forksOf(tx, parentId);
		const updates: DatabaseConversation[] = [];

		for (const child of directChildren) {
			if (excludeIds.has(child.id)) continue;

			updates.push({ ...child, forkedFromConversationId: newParent });
		}

		await Promise.all(updates.map((child) => conversations.put(child)));
	}
}
