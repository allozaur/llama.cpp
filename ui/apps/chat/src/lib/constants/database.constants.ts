/**
 * Database-related constants (IndexedDB, Dexie).
 *
 * Centralized to ensure consistency across the app and simplify future
 * naming changes.
 */

import { STORAGE_APP_NAME } from './storage.constants';

/** IndexedDB database name */
export const DB_NAME = STORAGE_APP_NAME;

/**
 * IndexedDB store / table names.
 *
 * Sessions live in the `conversations` store, under the name every earlier
 * build reads and writes: for now the app and an older build share one
 * database, each seeing the other's sessions (see the title and name hooks
 * in LlamaUiDatabase). Moving them to a store of their own is a later version.
 */
export const IDXDB_TABLES = {
	groups: 'groups',
	messages: 'messages',
	sessions: 'conversations'
} as const;

/** IndexedDB store schemas */
export const IDXDB_STORE_SCHEMAS = {
	groups: 'id, updatedAt, name',
	messages: 'id, convId, type, role, timestamp, parent, children',
	// indexed as an older build declares it, `name` included: a changed index means a new version
	sessions: 'id, lastModified, currNode, name'
} as const;

/** Stores of schema version 1, before the groups table existed. */
export const IDXDB_STORES_V1 = {
	[IDXDB_TABLES.messages]: IDXDB_STORE_SCHEMAS.messages,
	[IDXDB_TABLES.sessions]: IDXDB_STORE_SCHEMAS.sessions
} as const;

/** Schema version new Dexie instances open the database at; bump with a new version block. */
export const IDXDB_VERSION = 2;
