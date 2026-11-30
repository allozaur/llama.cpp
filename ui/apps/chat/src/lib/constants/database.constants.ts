/**
 * Database-related constants (IndexedDB, Dexie).
 *
 * Centralized to ensure consistency across the app and simplify future
 * naming changes.
 */

import { STORAGE_APP_NAME } from './storage.constants';

/** IndexedDB database name */
export const DB_NAME = STORAGE_APP_NAME;

/** IndexedDB store / table names */
export const IDXDB_TABLES = {
	groups: 'groups',
	messages: 'messages',
	sessions: 'sessions'
} as const;

/**
 * Store the `sessions` store was created from at schema version 3. Dexie keeps
 * every store an earlier version declared unless a later one nulls it, so the
 * store survives the rename: a downgrade still finds its conversations where it
 * left them. Nothing reads or writes it after the rename migration.
 *
 * @deprecated Read by the version 3 migration only.
 */
export const IDXDB_TABLE_LEGACY_CONVERSATIONS = 'conversations';

/** IndexedDB store schemas */
export const IDXDB_STORE_SCHEMAS = {
	groups: 'id, updatedAt, name',
	messages: 'id, convId, type, role, timestamp, parent, children',
	sessions: 'id, lastModified, currNode, title, cwd'
} as const;

/**
 * Schema of the legacy conversations store, kept for the version 3 migration.
 *
 * @deprecated Superseded by {@link IDXDB_STORE_SCHEMAS}.sessions.
 */
export const IDXDB_STORE_SCHEMA_LEGACY_CONVERSATIONS = 'id, lastModified, currNode, name';

/** Combined Dexie stores definition — keys are table names, values are schemas */
export const IDXDB_STORES = {
	[IDXDB_TABLES.groups]: IDXDB_STORE_SCHEMAS.groups,
	[IDXDB_TABLES.messages]: IDXDB_STORE_SCHEMAS.messages,
	[IDXDB_TABLES.sessions]: IDXDB_STORE_SCHEMAS.sessions
} as const;

/** Stores of schema version 1, before the groups table existed. */
export const IDXDB_STORES_V1 = {
	[IDXDB_TABLE_LEGACY_CONVERSATIONS]: IDXDB_STORE_SCHEMA_LEGACY_CONVERSATIONS,
	[IDXDB_TABLES.messages]: IDXDB_STORE_SCHEMAS.messages
} as const;

/** Schema version new Dexie instances open the database at; bump with a new version block. */
export const IDXDB_VERSION = 3;
