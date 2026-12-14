// Guards the carry-over of the tabs setting and the open tabs list from their
// names before conversations became sessions. A saved choice and the tabs that
// were open survive the rename, the old keys do not stay orphaned in
// localStorage, and values already under the new names are left alone.

import {
	CONFIG_LOCALSTORAGE_KEY,
	SESSION_TABS_LOCALSTORAGE_KEY,
	SETTINGS_KEYS,
	STORAGE_APP_NAME
} from '@ggml-org/llama-ui/chat/constants/index.ts';
import { MigrationService } from '@ggml-org/llama-ui/chat/services/migration.service.ts';
import { beforeEach, describe, expect, it } from 'vitest';

const SESSION_TABS_RENAME_MIGRATION_ID = 'session-tabs-rename-v1';
const LEGACY_SETTING_KEY = 'conversationTabs';
const LEGACY_OPEN_TABS_KEY = `${STORAGE_APP_NAME}.conversationTabs`;
const OPEN_TABS = JSON.stringify(['a', 'b']);

async function runMigration() {
	const migration = MigrationService.getMigrations().find(
		(m) => m.id === SESSION_TABS_RENAME_MIGRATION_ID
	);

	await migration?.run();
}

function persistedConfig(): Record<string, unknown> {
	return JSON.parse(localStorage.getItem(CONFIG_LOCALSTORAGE_KEY) ?? '{}');
}

describe('session tabs rename', () => {
	beforeEach(() => {
		localStorage.removeItem(CONFIG_LOCALSTORAGE_KEY);
		localStorage.removeItem(LEGACY_OPEN_TABS_KEY);
		localStorage.removeItem(SESSION_TABS_LOCALSTORAGE_KEY);
		MigrationService.resetState();
	});

	it('is registered', () => {
		expect(
			MigrationService.getMigrations().some((m) => m.id === SESSION_TABS_RENAME_MIGRATION_ID)
		).toBe(true);
	});

	it('carries a saved off over to the new setting key', async () => {
		localStorage.setItem(CONFIG_LOCALSTORAGE_KEY, JSON.stringify({ [LEGACY_SETTING_KEY]: false }));
		await runMigration();

		expect(persistedConfig()).toEqual({ [SETTINGS_KEYS.SESSION_TABS]: false });
	});

	it('keeps a value already under the new setting key', async () => {
		localStorage.setItem(
			CONFIG_LOCALSTORAGE_KEY,
			JSON.stringify({ [LEGACY_SETTING_KEY]: false, [SETTINGS_KEYS.SESSION_TABS]: true })
		);
		await runMigration();

		expect(persistedConfig()).toEqual({ [SETTINGS_KEYS.SESSION_TABS]: true });
	});

	it('moves the open tabs to the new key', async () => {
		localStorage.setItem(LEGACY_OPEN_TABS_KEY, OPEN_TABS);
		await runMigration();

		expect(localStorage.getItem(SESSION_TABS_LOCALSTORAGE_KEY)).toBe(OPEN_TABS);
		expect(localStorage.getItem(LEGACY_OPEN_TABS_KEY)).toBeNull();
	});

	it('keeps open tabs already under the new key', async () => {
		localStorage.setItem(LEGACY_OPEN_TABS_KEY, JSON.stringify(['old']));
		localStorage.setItem(SESSION_TABS_LOCALSTORAGE_KEY, OPEN_TABS);
		await runMigration();

		expect(localStorage.getItem(SESSION_TABS_LOCALSTORAGE_KEY)).toBe(OPEN_TABS);
		expect(localStorage.getItem(LEGACY_OPEN_TABS_KEY)).toBeNull();
	});

	it('leaves a config without the old key untouched', async () => {
		const stored = JSON.stringify({ theme: 'dark' });

		localStorage.setItem(CONFIG_LOCALSTORAGE_KEY, stored);
		await runMigration();

		expect(localStorage.getItem(CONFIG_LOCALSTORAGE_KEY)).toBe(stored);
	});
});
