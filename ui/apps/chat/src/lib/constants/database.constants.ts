/**
 * Database-related constants (IndexedDB).
 *
 * Centralized to ensure consistency across the app and simplify future
 * naming changes.
 */

/** IndexedDB store / table names */
export const IDXDB_TABLES = {
	conversations: 'conversations',
	groups: 'groups',
	messages: 'messages'
} as const;

/**
 * Indexes of each store, every one keyed by `id`. Each index is named after
 * the field it covers and is neither unique nor multi-entry: the layout Dexie
 * created from its `'id, lastModified, ...'` schemas, kept so existing
 * databases open unchanged.
 */
export const IDXDB_STORE_INDEXES = {
	conversations: ['lastModified', 'currNode', 'name'],
	groups: ['updatedAt', 'name'],
	messages: ['convId', 'type', 'role', 'timestamp', 'parent', 'children']
} as const satisfies Record<keyof typeof IDXDB_TABLES, readonly string[]>;

/** Primary key path of every store */
export const IDXDB_KEY_PATH = 'id';

/**
 * IndexedDB version the database is opened at. Dexie stored its schema
 * version 2 (groups added) as 2 * 10; a new store or index bumps this.
 */
export const IDXDB_VERSION = 20;
