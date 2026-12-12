// Current time, Runtime info and Search chats run without asking by default: the always allowed list holds only what someone allowed, so a migration adds the defaults to it once

import {
	ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY,
	DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS
} from '@ggml-org/llama-ui/chat/constants/index.ts';
import { BuiltInTool, ToolSource } from '@ggml-org/llama-ui/chat/enums/index.ts';
import { MigrationService } from '@ggml-org/llama-ui/chat/services/migration.service.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const MIGRATION_ID = 'default-always-allowed-tools-v1';
const RUN_JAVASCRIPT_KEY = `${ToolSource.BROWSER}:${BuiltInTool.BROWSER_RUN_JAVASCRIPT}`;
const ALLOWED_BY_HAND_KEY = `${ToolSource.SERVER}:${BuiltInTool.SERVER_READ_FILE}`;

async function runMigration() {
	await MigrationService.getMigrations()
		.find((m) => m.id === MIGRATION_ID)
		?.run();
}

function storedAllowed(): unknown {
	return JSON.parse(localStorage.getItem(ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY) ?? 'null');
}

describe('default always allowed tools migration', () => {
	beforeEach(() => localStorage.removeItem(ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY));
	afterEach(() => localStorage.removeItem(ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY));

	it('is registered', () => {
		expect(MigrationService.getMigrations().map((m) => m.id)).toContain(MIGRATION_ID);
	});

	it('allows the defaults on a fresh install, and Run JavaScript is not one of them', async () => {
		await runMigration();
		expect(storedAllowed()).toEqual([...DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS]);
		expect(DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS).not.toContain(RUN_JAVASCRIPT_KEY);
	});

	it('adds the defaults to what was allowed by hand, once each', async () => {
		localStorage.setItem(
			ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY,
			JSON.stringify([ALLOWED_BY_HAND_KEY, DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS[0]])
		);
		await runMigration();
		expect(storedAllowed()).toEqual([
			ALLOWED_BY_HAND_KEY,
			DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS[0],
			...DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS.slice(1)
		]);
	});

	it('starts the list anew when it cannot be read', async () => {
		localStorage.setItem(ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY, '{not json');
		await runMigration();
		expect(storedAllowed()).toEqual([...DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS]);
	});
});
