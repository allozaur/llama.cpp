// update_session runs without asking, as the other defaults do; it came after them, so a migration of its own adds it to the always allowed list once

import {
	ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY,
	UPDATE_SESSION_TOOL_KEY
} from '@ggml-org/llama-ui/chat/constants/index.ts';
import { BuiltInTool, ToolSource } from '@ggml-org/llama-ui/chat/enums/index.ts';
import { MigrationService } from '@ggml-org/llama-ui/chat/services/migration.service.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const MIGRATION_ID = 'update-session-always-allowed-v1';
const ALLOWED_BY_HAND_KEY = `${ToolSource.SERVER}:${BuiltInTool.SERVER_READ_FILE}`;

async function runMigration() {
	await MigrationService.getMigrations()
		.find((m) => m.id === MIGRATION_ID)
		?.run();
}

function storedAllowed(): unknown {
	return JSON.parse(localStorage.getItem(ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY) ?? 'null');
}

describe('update_session always allowed migration', () => {
	beforeEach(() => localStorage.removeItem(ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY));
	afterEach(() => localStorage.removeItem(ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY));

	it('is registered after the defaults', () => {
		const ids = MigrationService.getMigrations().map((m) => m.id);

		expect(ids.indexOf(MIGRATION_ID)).toBeGreaterThan(
			ids.indexOf('default-always-allowed-tools-v1')
		);
	});

	it('adds update_session to what was allowed, once', async () => {
		localStorage.setItem(
			ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY,
			JSON.stringify([ALLOWED_BY_HAND_KEY, UPDATE_SESSION_TOOL_KEY])
		);
		await runMigration();
		expect(storedAllowed()).toEqual([ALLOWED_BY_HAND_KEY, UPDATE_SESSION_TOOL_KEY]);
	});

	it('starts the list with update_session when there is none', async () => {
		await runMigration();
		expect(storedAllowed()).toEqual([UPDATE_SESSION_TOOL_KEY]);
	});
});
