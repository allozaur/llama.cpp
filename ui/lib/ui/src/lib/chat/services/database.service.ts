/**
 * DatabaseService - IndexedDB persistence for sessions, messages, groups and prompts
 *
 * Thin Dexie layer over the sessions/messages/groups/prompts tables: CRUD, tree
 * navigation (descendants, reparenting) and cascading deletes. No reactive
 * state; consumed by conversationsStore, groupsStore, promptsStore and the chat flows.
 */

import {
	IDXDB_STORE_SCHEMAS,
	IDXDB_STORES_V1,
	IDXDB_TABLES,
	IDXDB_VERSION,
	IDXDB_VERSION_GROUPS,
	STORAGE_APP_NAME
} from '#lib/chat/constants/index.ts';
import { MessageRole } from '#lib/chat/enums/index.ts';
import type {
	DatabasePrompt,
	DatabaseSession,
	ExportedSession,
	McpServerOverride
} from '#lib/chat/types/database.js';
import type { Group } from '#lib/chat/types/groups.js';
import { filterByLeafNodeId, findDescendantMessages, uuid } from '#lib/chat/utils/index.ts';
import Dexie, {
	type DBCore,
	type DBCoreTransaction,
	type EntityTable,
	type Middleware
} from 'dexie';

/**
 * A session as the `conversations` store holds it: the same record, with the
 * label an older build reads in `name` beside the `title` the app reads.
 */
type SessionRow = Omit<Partial<DatabaseSession>, 'title'> & { name?: string; title?: string };

/**
 * Shapes a row an older build wrote, its label in `name` alone, into a session.
 * The read hook does the same for every row read; this is for rows read from a
 * database outside the app's own, which runs no hooks.
 *
 * @param row - A row of a `conversations` store
 * @returns The equivalent session
 */
export function sessionFromLegacyConversation(row: SessionRow): DatabaseSession {
	return { ...row, title: row.name ?? row.title ?? '' } as DatabaseSession;
}

/**
 * Titles a row read from the store from `name`, the label an older build keeps current. In place,
 * never copied: Dexie's `modify` edits the very object it read before writing it back.
 */
function withTitle<T>(row: T): T {
	if (row && typeof row === 'object') {
		const session = row as SessionRow;

		session.title = session.name ?? session.title ?? '';
	}

	return row;
}

/**
 * Titles the rows of Dexie's bulk queries (an ordered or ranged `toArray`), which read past the
 * table's `reading` hook; every other read goes through the hook.
 */
const SESSION_QUERY_TITLES: Middleware<DBCore> = {
	create: (down) => ({
		...down,
		table: (name) => {
			const table = down.table(name);

			if (name !== IDXDB_TABLES.sessions) return table;

			return {
				...table,
				query: async (req) => {
					const res = await table.query(req);

					if (req.values) res.result.forEach(withTitle);

					return res;
				}
			};
		}
	}),
	name: 'SessionQueryTitles',
	stack: 'dbcore'
};

/** What a write changed, as the session sync reads it. */
export interface DatabaseChange {
	/** A write the sync can't trace to its sessions, e.g. a cleared table: compare them all */
	all: boolean;
	groups: boolean;
	sessionIds: string[];
}

type DatabaseChangeListener = (change: DatabaseChange) => void;

const changeListeners = new Set<DatabaseChangeListener>();
// the tables the session sync keeps in step with llama-server's copy
const SYNCED_TABLES = new Set<string>([
	IDXDB_TABLES.groups,
	IDXDB_TABLES.messages,
	IDXDB_TABLES.sessions
]);
// the transactions that write what the sync brought in: telling the sync about them would send it straight back
const remoteTransactions = new WeakSet<DBCoreTransaction>();
/** Tells the listeners which sessions and whether the groups each write changed, once it is through. */
const SESSION_CHANGES: Middleware<DBCore> = {
	create: (down) => ({
		...down,
		table: (name) => {
			const table = down.table(name);

			if (!SYNCED_TABLES.has(name)) return table;

			return {
				...table,
				mutate: async (req) => {
					if (changeListeners.size === 0 || remoteTransactions.has(req.trans)) {
						return table.mutate(req);
					}

					const change: DatabaseChange = { all: false, groups: false, sessionIds: [] };

					if (name === IDXDB_TABLES.groups) change.groups = true;
					else if (req.type === 'deleteRange') change.all = true;
					else if (name === IDXDB_TABLES.sessions) {
						change.sessionIds =
							req.type === 'delete' ? (req.keys as string[]) : req.values.map((row) => row.id);
					} else if (name === IDXDB_TABLES.messages) {
						// a deleted message names its session only in the row: read it before it goes
						const rows =
							req.type === 'delete'
								? await table.getMany({ keys: req.keys, trans: req.trans })
								: req.values;

						change.sessionIds = rows.filter(Boolean).map((row) => row.convId);
					}

					const res = await table.mutate(req);

					for (const listener of changeListeners) listener(change);

					return res;
				}
			};
		}
	}),
	name: 'SessionChanges',
	stack: 'dbcore'
};

/**
 * The app database and its whole schema history.
 *
 * Sessions are kept where an older build keeps its conversations, so the two
 * share their data while both are in use. The label is written under both
 * names, and read from `name`: an older build renames a session by `name`
 * alone, so `name` is always the newer of the two. Everything else an older
 * build leaves where it was (a `put` writes back what it read).
 *
 * Exported so the cross-database copy in MigrationService opens it through the
 * same version chain: a Dexie instance declaring only the latest version would
 * miss the stores earlier versions declared.
 */
export class LlamaUiDatabase extends Dexie {
	[IDXDB_TABLES.groups]!: EntityTable<Group, 'id'>;
	[IDXDB_TABLES.messages]!: EntityTable<DatabaseMessage, string>;
	[IDXDB_TABLES.prompts]!: EntityTable<DatabasePrompt, 'id'>;
	[IDXDB_TABLES.sessions]!: EntityTable<DatabaseSession, 'id'>;

	/** @param name - Database name; the app's own, unless a test opens a copy */
	constructor(name: string = STORAGE_APP_NAME) {
		super(name);

		this.version(1).stores(IDXDB_STORES_V1);
		this.version(IDXDB_VERSION_GROUPS).stores({
			[IDXDB_TABLES.groups]: IDXDB_STORE_SCHEMAS.groups
		});

		const sessions = this.table(IDXDB_TABLES.sessions);

		// a lookup of a missing id reads nothing, which passes through as nothing
		sessions.hook('reading', (row: SessionRow | undefined) => withTitle(row));
		sessions.hook('creating', (_key, row: SessionRow) => {
			row.name = row.title ?? row.name ?? '';
		});
		sessions.hook('updating', (changes: Partial<SessionRow>) =>
			'title' in changes ? { name: changes.title ?? '' } : undefined
		);
		this.use(SESSION_QUERY_TITLES);
		this.version(IDXDB_VERSION).stores({
			[IDXDB_TABLES.prompts]: IDXDB_STORE_SCHEMAS.prompts
		});
	}
}

const db = new LlamaUiDatabase();

// the app's own database only: a copy another database is migrated through isn't synced
db.use(SESSION_CHANGES);

export class DatabaseService {
	/**
	 * Replaces the groups with the ones the sync brought in, without telling the change listeners.
	 *
	 * @param groups - All groups
	 */
	static async applyRemoteGroups(groups: Group[]): Promise<void> {
		await db.transaction('rw', db[IDXDB_TABLES.groups], async (tx) => {
			remoteTransactions.add(tx.idbtrans as unknown as DBCoreTransaction);
			await db[IDXDB_TABLES.groups].clear();
			await db[IDXDB_TABLES.groups].bulkPut(groups);
		});
	}

	/**
	 * Writes a session as the sync brought it in, its messages replacing the ones kept here,
	 * without telling the change listeners.
	 *
	 * @param session - The session row
	 * @param messages - All of its messages
	 */
	static async applyRemoteSession(
		session: DatabaseSession,
		messages: DatabaseMessage[]
	): Promise<void> {
		await db.transaction(
			'rw',
			[db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.messages]],
			async (tx) => {
				remoteTransactions.add(tx.idbtrans as unknown as DBCoreTransaction);
				await db[IDXDB_TABLES.messages].where('convId').equals(session.id).delete();
				await db[IDXDB_TABLES.messages].bulkPut(messages);
				await db[IDXDB_TABLES.sessions].put(session);
			}
		);
	}

	/**
	 * Deletes a session another browser deleted, with its messages, without telling the change
	 * listeners. Its forks stay: the deletion that reached the record already moved them.
	 *
	 * @param id - Session ID
	 */
	static async applyRemoteSessionDeletion(id: string): Promise<void> {
		await db.transaction(
			'rw',
			[db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.messages]],
			async (tx) => {
				remoteTransactions.add(tx.idbtrans as unknown as DBCoreTransaction);
				await db[IDXDB_TABLES.messages].where('convId').equals(id).delete();
				await db[IDXDB_TABLES.sessions].delete(id);
			}
		);
	}

	/**
	 * Deletes multiple conversations in a single transaction. Each deleted
	 * conversation has its direct children reparented to the nearest surviving
	 * ancestor (or promoted to top-level). Children also in `ids` are dropped
	 * entirely rather than reparented.
	 *
	 * @param ids - Conversation IDs to delete
	 */
	static async bulkDeleteSessions(ids: string[]): Promise<void> {
		const cleanIds = ids.filter((id): id is string => typeof id === 'string' && id.length > 0);

		if (cleanIds.length === 0) return;

		const idSet = new Set(cleanIds);

		await db.transaction('rw', [db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.messages]], async () => {
			// Pre-load each to-delete conversation so the per-id reparent
			// walk-up doesn't ping-pong the same ancestry chain.
			const prefetched = new Map<string, DatabaseSession>();

			let frontier = [...cleanIds];

			const requested = new Set<string>(frontier);

			while (frontier.length > 0) {
				const fetched = await db[IDXDB_TABLES.sessions].bulkGet(frontier);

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
				await this.reparentDirectChildren(id, idSet, prefetched);
			}

			await db[IDXDB_TABLES.sessions].bulkDelete(cleanIds);
			await db[IDXDB_TABLES.messages].where('convId').anyOf(cleanIds).delete();
		});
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

		await db.transaction('rw', db[IDXDB_TABLES.sessions], async () => {
			const convs = await db[IDXDB_TABLES.sessions].bulkGet(cleanIds);
			const updates = convs
				.filter((conv): conv is DatabaseSession => !!conv)
				.map((conv) => ({ ...conv, archived }));

			if (updates.length === 0) return;

			await db[IDXDB_TABLES.sessions].bulkPut(updates);
		});
	}

	/**
	 * Toggles the pinned status of each conversation in `ids` inside a single
	 * transaction. Treats `pinned === undefined` as `false`, matching the
	 * semantics of {@link toggleSessionPin} where `!undefined` evaluates
	 * to `true`. Returns the resulting pinned state for every id that was
	 * updated; missing ids are omitted from the map.
	 *
	 * @param ids - Conversation IDs to toggle
	 * @returns Map of id -> new pinned state
	 */
	static async bulkToggleSessionPins(ids: string[]): Promise<Map<string, boolean>> {
		const cleanIds = ids.filter((id): id is string => typeof id === 'string' && id.length > 0);
		const result = new Map<string, boolean>();

		if (cleanIds.length === 0) return result;

		await db.transaction('rw', db[IDXDB_TABLES.sessions], async () => {
			const convs = await db[IDXDB_TABLES.sessions].bulkGet(cleanIds);
			const updates: DatabaseSession[] = [];

			for (let i = 0; i < cleanIds.length; i++) {
				const conv = convs[i];

				if (!conv) continue;

				const newPinned = !conv.pinned;
				const updated: DatabaseSession = { ...conv, pinned: newPinned };

				// a pinned chat shows under Pinned, which files no archived chat away
				if (newPinned) delete updated.archived;

				updates.push(updated);
				result.set(cleanIds[i], newPinned);
			}

			if (updates.length === 0) return;

			await db[IDXDB_TABLES.sessions].bulkPut(updates);
		});

		return result;
	}

	/**
	 * Creates a new group.
	 *
	 * @returns The created group
	 */
	static async createGroup(group: Group): Promise<Group> {
		await db[IDXDB_TABLES.groups].add(group);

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
		return await db.transaction(
			'rw',
			[db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.messages]],
			async () => {
				// Handle null parent (root message case)
				if (parentId !== null) {
					const parentMessage = await db[IDXDB_TABLES.messages].get(parentId);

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

				await db[IDXDB_TABLES.messages].add(newMessage);

				// Update parent's children array if parent exists
				if (parentId !== null) {
					await this.addChildToParent(parentId, newMessage.id);
				}

				await this.updateSession(message.convId, {
					currNode: newMessage.id
				});

				return newMessage;
			}
		);
	}

	/**
	 * Creates a prompt in the library.
	 *
	 * @returns The created prompt
	 */
	static async createPrompt(prompt: DatabasePrompt): Promise<DatabasePrompt> {
		await db[IDXDB_TABLES.prompts].add(prompt);

		return prompt;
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

		await db[IDXDB_TABLES.messages].add(rootMessage);

		return rootMessage.id;
	}

	/**
	 * Creates a new session.
	 *
	 * @param title - Title of the session
	 * @param fields - Optional extra fields (e.g. reasoningEffort)
	 * @returns The created session
	 */
	static async createSession(
		title: string,
		fields?: Partial<Omit<DatabaseSession, 'id' | 'title' | 'lastModified'>>
	): Promise<DatabaseSession> {
		const conversation: DatabaseSession = {
			currNode: '',
			id: uuid(),
			lastModified: Date.now(),
			title,
			...fields
		};

		await db[IDXDB_TABLES.sessions].add(conversation);

		return conversation;
	}

	/**
	 * Creates a system prompt message for a conversation.
	 *
	 * @param convId - Conversation ID
	 * @param systemPrompt - The system prompt content (must be non-empty)
	 * @param parentId - Parent message ID (typically the root message)
	 * @param extra - Extras of the message, e.g. the prompt it is made from
	 * @returns The created system message
	 * @throws Error if systemPrompt is empty or the parent message does not exist
	 */
	static async createSystemMessage(
		convId: string,
		systemPrompt: string,
		parentId: string,
		extra?: DatabaseMessageExtra[]
	): Promise<DatabaseMessage> {
		const trimmedPrompt = systemPrompt.trim();

		if (!trimmedPrompt) {
			throw new Error('Cannot create system message with empty content');
		}

		return await db.transaction('rw', db[IDXDB_TABLES.messages], async () => {
			const parentMessage = await db[IDXDB_TABLES.messages].get(parentId);

			if (!parentMessage) {
				throw new Error(`Parent message ${parentId} not found`);
			}

			const systemMessage: DatabaseMessage = {
				children: [],
				content: trimmedPrompt,
				convId,
				extra,
				id: uuid(),
				parent: parentId,
				role: MessageRole.SYSTEM,
				timestamp: Date.now(),
				type: MessageRole.SYSTEM
			};

			await db[IDXDB_TABLES.messages].add(systemMessage);
			await this.addChildToParent(parentId, systemMessage.id);

			return systemMessage;
		});
	}

	/**
	 * Deletes a group. Its conversations stay, out of any group.
	 *
	 * @param id - Group ID
	 */
	static async deleteGroup(id: string): Promise<void> {
		await db.transaction('rw', [db[IDXDB_TABLES.groups], db[IDXDB_TABLES.sessions]], async () => {
			await db[IDXDB_TABLES.groups].delete(id);
			await db[IDXDB_TABLES.sessions]
				.filter((conversation) => conversation.groupId === id)
				.modify((conversation) => {
					delete conversation.groupId;
				});
		});
	}

	/**
	 * Deletes a message and removes it from its parent's children array.
	 *
	 * @param messageId - ID of the message to delete
	 */
	static async deleteMessage(messageId: string): Promise<void> {
		await db.transaction('rw', db[IDXDB_TABLES.messages], async () => {
			const message = await db[IDXDB_TABLES.messages].get(messageId);

			if (!message) return;

			await this.removeChildFromParent(messageId);

			await db[IDXDB_TABLES.messages].delete(messageId);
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
		return await db.transaction('rw', db[IDXDB_TABLES.messages], async () => {
			// Get all messages in the conversation to find descendants
			const allMessages = await db[IDXDB_TABLES.messages]
				.where('convId')
				.equals(conversationId)
				.toArray();
			const descendants = findDescendantMessages(allMessages, messageId);
			const allToDelete = [messageId, ...descendants];

			await this.removeChildFromParent(messageId);

			// Delete all messages in the branch
			await db[IDXDB_TABLES.messages].bulkDelete(allToDelete);

			return allToDelete;
		});
	}

	/**
	 * Deletes a prompt from the library. Messages made from it keep their content.
	 *
	 * @param id - Prompt ID
	 */
	static async deletePrompt(id: string): Promise<void> {
		await db[IDXDB_TABLES.prompts].delete(id);
	}

	/**
	 * Deletes a conversation and all its messages.
	 *
	 * @param id - Conversation ID
	 */
	static async deleteSession(id: string, options?: { deleteWithForks?: boolean }): Promise<void> {
		await db.transaction('rw', [db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.messages]], async () => {
			if (options?.deleteWithForks) {
				// Recursively collect all descendant IDs
				const idsToDelete: string[] = [];
				const queue = [id];

				while (queue.length > 0) {
					const parentId = queue.pop()!;
					const children = await db[IDXDB_TABLES.sessions]
						.filter((c) => c.forkedFromConversationId === parentId)
						.toArray();

					for (const child of children) {
						idsToDelete.push(child.id);
						queue.push(child.id);
					}
				}

				for (const forkId of idsToDelete) {
					await db[IDXDB_TABLES.sessions].delete(forkId);
					await db[IDXDB_TABLES.messages].where('convId').equals(forkId).delete();
				}
			} else {
				await this.reparentDirectChildren(id);
			}

			await db[IDXDB_TABLES.sessions].delete(id);
			await db[IDXDB_TABLES.messages].where('convId').equals(id).delete();
		});
	}

	/**
	 * Forks a conversation at a specific message, creating a new conversation
	 * containing all messages from the root up to (and including) the target message.
	 *
	 * @param sourceConvId - The source session ID
	 * @param atMessageId - The message ID to fork at (the new session ends here)
	 * @param options - Fork options (title and whether to include attachments)
	 * @returns The newly created session
	 */
	static async forkSession(
		sourceConvId: string,
		atMessageId: string,
		options: { includeAttachments: boolean; title: string }
	): Promise<DatabaseSession> {
		return await db.transaction(
			'rw',
			[db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.messages]],
			async () => {
				const sourceConv = await db[IDXDB_TABLES.sessions].get(sourceConvId);

				if (!sourceConv) {
					throw new Error(`Source conversation ${sourceConvId} not found`);
				}

				const allMessages = await db[IDXDB_TABLES.messages]
					.where('convId')
					.equals(sourceConvId)
					.toArray();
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
				const newConv: DatabaseSession = {
					agent: sourceConv.agent,
					codingAgent: sourceConv.codingAgent,
					currNode: lastClonedMessage.id,
					cwd: sourceConv.cwd,
					disabledToolCategories: sourceConv.disabledToolCategories
						? [...sourceConv.disabledToolCategories]
						: undefined,
					disabledTools: sourceConv.disabledTools ? [...sourceConv.disabledTools] : undefined,
					folders: sourceConv.folders ? [...sourceConv.folders] : undefined,
					forkedFromConversationId: sourceConvId,
					groupId: sourceConv.groupId,
					harness: sourceConv.harness,
					id: newConvId,
					lastModified: Date.now(),
					mcpServerOverrides: sourceConv.mcpServerOverrides
						? sourceConv.mcpServerOverrides.map((o: McpServerOverride) => ({
								enabled: o.enabled,
								serverId: o.serverId
							}))
						: undefined,
					// a fork keeps the summary: it describes the path the two sessions share
					summary: sourceConv.summary,
					title: options.title,
					// a fork works on in the same worktrees, which go once no session uses them
					worktree: sourceConv.worktree,
					worktrees: sourceConv.worktrees ? { ...sourceConv.worktrees } : undefined
				};

				await db[IDXDB_TABLES.sessions].add(newConv);
				await db[IDXDB_TABLES.messages].bulkAdd(clonedMessages);

				return newConv;
			}
		);
	}

	/**
	 * Gets all groups, newest first by creation, the order new ones join the
	 * loaded list in, so a rename does not move a group on the next load.
	 *
	 * @returns Array of groups
	 */
	static async getAllGroups(): Promise<Group[]> {
		const groups = await db[IDXDB_TABLES.groups].toArray();

		return groups.sort((a, b) => b.createdAt - a.createdAt);
	}

	/**
	 * Gets all prompts in the library, most recently edited first.
	 *
	 * @returns Array of prompts
	 */
	static async getAllPrompts(): Promise<DatabasePrompt[]> {
		return await db[IDXDB_TABLES.prompts].orderBy('lastModified').reverse().toArray();
	}

	/**
	 * Gets all conversations, sorted by last modified time (newest first).
	 *
	 * @returns Array of conversations
	 */
	static async getAllSessions(): Promise<DatabaseSession[]> {
		return await db[IDXDB_TABLES.sessions].orderBy('lastModified').reverse().toArray();
	}

	/**
	 * Reads the messages `holds` accepts, newest first, a page at a time, so a long history
	 * is never read as a whole.
	 *
	 * @param holds - Whether a message belongs in the result
	 * @param limit - How many messages to return at most
	 * @param upTo - Only messages this old or older, to go on from the last one of a page
	 */
	static async getMessagesHolding(
		holds: (message: DatabaseMessage) => boolean,
		limit: number,
		upTo?: number
	): Promise<DatabaseMessage[]> {
		const messages = db[IDXDB_TABLES.messages];
		const range =
			upTo === undefined
				? messages.orderBy('timestamp')
				: messages.where('timestamp').belowOrEqual(upTo);

		return await range.reverse().filter(holds).limit(limit).toArray();
	}

	/**
	 * Gets the messages written at or after `timestamp`, in any conversation.
	 *
	 * @param timestamp - Epoch ms
	 * @returns Messages, oldest first
	 */
	static async getMessagesSince(timestamp: number): Promise<DatabaseMessage[]> {
		return await db[IDXDB_TABLES.messages].where('timestamp').aboveOrEqual(timestamp).toArray();
	}

	/**
	 * Gets a conversation by ID.
	 *
	 * @param id - Conversation ID
	 * @returns The conversation if found, otherwise undefined
	 */
	static async getSession(id: string): Promise<DatabaseSession | undefined> {
		return await db[IDXDB_TABLES.sessions].get(id);
	}

	/**
	 * Gets all messages in a conversation, sorted by timestamp (oldest first).
	 *
	 * @param convId - Conversation ID
	 * @returns Array of messages in the conversation
	 */
	static async getSessionMessages(convId: string): Promise<DatabaseMessage[]> {
		return await db[IDXDB_TABLES.messages].where('convId').equals(convId).sortBy('timestamp');
	}

	/**
	 * Loads multiple conversations with all of their messages in two bulk
	 * reads. Missing conversations are silently omitted from the result.
	 *
	 * @param convIds - Conversation IDs to load
	 * @returns Map of id -> { conv, messages }. Messages are sorted ascending by timestamp.
	 */
	static async getSessionsWithMessages(convIds: string[]): Promise<Map<string, ExportedSession>> {
		const result = new Map<string, ExportedSession>();
		const cleanIds = convIds.filter((id): id is string => typeof id === 'string' && id.length > 0);

		if (cleanIds.length === 0) return result;

		const [convs, allMessages] = await Promise.all([
			db[IDXDB_TABLES.sessions].bulkGet(cleanIds),
			db[IDXDB_TABLES.messages].where('convId').anyOf(cleanIds).toArray()
		]);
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
	 * Imports multiple conversations and their messages.
	 * Skips conversations that already exist.
	 *
	 * @param data - Array of { conv, messages } objects
	 * @returns The conversations written to the database and the ones skipped
	 */
	static async importSessions(
		data: ExportedSession[]
	): Promise<{ imported: DatabaseSession[]; skipped: DatabaseSession[] }> {
		const imported: DatabaseSession[] = [];
		const skipped: DatabaseSession[] = [];

		return await db.transaction(
			'rw',
			[db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.groups], db[IDXDB_TABLES.messages]],
			async () => {
				for (const item of data) {
					const { messages } = item;
					const existing = await db[IDXDB_TABLES.sessions].get(item.conv.id);

					if (existing) {
						skipped.push(item.conv);

						continue;
					}

					const conv = { ...item.conv };
					const groupId = await DatabaseService.importGroup(item);

					if (groupId) conv.groupId = groupId;
					else delete conv.groupId;

					await db[IDXDB_TABLES.sessions].add(conv);
					for (const msg of messages) {
						await db[IDXDB_TABLES.messages].put(msg);
					}

					imported.push(conv);
				}

				return { imported, skipped };
			}
		);
	}

	/**
	 * Listens to every write of the app's own (not the sync's), once it is through.
	 *
	 * @param listener - Told which sessions and whether the groups changed
	 * @returns Stops listening
	 */
	static onChange(listener: DatabaseChangeListener): () => void {
		changeListeners.add(listener);

		return () => changeListeners.delete(listener);
	}

	/** Run `fn` in a readonly transaction over all tables. `fn` must await only Dexie calls, else the transaction commits early */
	static async readOnly<T>(
		fn: (tables: {
			[K in keyof typeof IDXDB_TABLES]: LlamaUiDatabase[(typeof IDXDB_TABLES)[K]];
		}) => Promise<T>
	): Promise<T> {
		// handed over by their names in the app, which for sessions is not the store's own
		return db.transaction('r', [db[IDXDB_TABLES.sessions], db[IDXDB_TABLES.messages]], () =>
			fn({
				groups: db[IDXDB_TABLES.groups],
				messages: db[IDXDB_TABLES.messages],
				prompts: db[IDXDB_TABLES.prompts],
				sessions: db[IDXDB_TABLES.sessions]
			})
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
	static async setSessionsGroup(ids: string[], groupId: string | null): Promise<void> {
		await db[IDXDB_TABLES.sessions]
			.where('id')
			.anyOf(ids)
			.modify((conversation) => {
				if (groupId) {
					conversation.groupId = groupId;

					if (conversation.pinned) conversation.pinned = false;

					if (conversation.archived) conversation.archived = false;
				} else {
					delete conversation.groupId;
				}
			});
	}

	/**
	 * Toggles the pinned status of a conversation.
	 *
	 * @param id - Conversation ID
	 * @returns The new pinned status
	 */
	static async toggleSessionPin(id: string): Promise<boolean> {
		const conversation = await db[IDXDB_TABLES.sessions].get(id);

		if (!conversation) {
			throw new Error(`Conversation ${id} not found`);
		}

		const newPinnedState = !conversation.pinned;

		await this.updateSession(id, { pinned: newPinnedState });

		return newPinnedState;
	}

	/**
	 * Updates the conversation's current node (active branch).
	 * This determines which conversation path is currently being viewed.
	 *
	 * @param convId - Conversation ID
	 * @param nodeId - Message ID to set as current node
	 */
	static async updateCurrentNode(convId: string, nodeId: string): Promise<void> {
		await this.updateSession(convId, {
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
		await db[IDXDB_TABLES.groups].update(id, updates);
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
		await db[IDXDB_TABLES.messages].update(id, updates);
	}

	/**
	 * Updates a prompt in the library.
	 *
	 * @param id - Prompt ID
	 * @param updates - Partial updates to apply
	 */
	static async updatePrompt(
		id: string,
		updates: Partial<Omit<DatabasePrompt, 'id'>>
	): Promise<void> {
		await db[IDXDB_TABLES.prompts].update(id, updates);
	}

	/**
	 * Updates a conversation. `lastModified` is never stamped implicitly;
	 * pass it in `updates` to bump the conversation in recency ordering.
	 *
	 * @param id - Conversation ID
	 * @param updates - Partial updates to apply
	 * @returns Promise that resolves when the conversation is updated
	 */
	static async updateSession(
		id: string,
		updates: Partial<Omit<DatabaseSession, 'id'>>
	): Promise<void> {
		await db[IDXDB_TABLES.sessions].update(id, updates);
	}

	/**
	 * Appends a child id to a parent message's children array.
	 */
	private static async addChildToParent(parentId: string, childId: string): Promise<void> {
		const parent = await db[IDXDB_TABLES.messages].get(parentId);

		if (!parent) return;

		await db[IDXDB_TABLES.messages].update(parentId, {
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
	private static async importGroup(item: ExportedSession): Promise<string | undefined> {
		const groups = db[IDXDB_TABLES.groups];

		if (!item.group) {
			const { groupId } = item.conv;

			return groupId && (await groups.get(groupId)) ? groupId : undefined;
		}

		const { id, name } = item.group;

		if (await groups.get(id)) return id;

		const sameName = await groups.where('name').equals(name).first();

		if (sameName) return sameName.id;

		const now = Date.now();

		await groups.add({ createdAt: now, id, name, updatedAt: now });

		return id;
	}

	/**
	 * Removes a child id from its parent message's children array.
	 */
	private static async removeChildFromParent(messageId: string): Promise<void> {
		const message = await db[IDXDB_TABLES.messages].get(messageId);

		if (!message?.parent) return;

		const parent = await db[IDXDB_TABLES.messages].get(message.parent);

		if (!parent) return;

		parent.children = parent.children.filter((childId: string) => childId !== messageId);
		await db[IDXDB_TABLES.messages].put(parent);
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
		parentId: string,
		excludeIds: ReadonlySet<string> = new Set(),
		prefetched?: ReadonlyMap<string, DatabaseSession>
	): Promise<void> {
		const conv = prefetched?.get(parentId) ?? (await db[IDXDB_TABLES.sessions].get(parentId));

		if (!conv) return;

		let newParent = conv.forkedFromConversationId;

		const visited = new Set<string>([parentId]);

		while (newParent && excludeIds.has(newParent)) {
			if (visited.has(newParent)) {
				newParent = undefined;

				break;
			}

			visited.add(newParent);
			const next = prefetched?.get(newParent) ?? (await db[IDXDB_TABLES.sessions].get(newParent));

			if (!next) {
				newParent = undefined;

				break;
			}

			newParent = next.forkedFromConversationId;
		}

		const directChildren = await db[IDXDB_TABLES.sessions]
			.filter((c) => c.forkedFromConversationId === parentId)
			.toArray();
		const updates: DatabaseSession[] = [];

		for (const child of directChildren) {
			if (excludeIds.has(child.id)) continue;

			updates.push({ ...child, forkedFromConversationId: newParent });
		}

		if (updates.length === 0) return;

		await db[IDXDB_TABLES.sessions].bulkPut(updates);
	}
}
