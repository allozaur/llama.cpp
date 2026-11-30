/**
 * The update_session tool: what it writes, what it refuses, and what the model
 * is told either way.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/services/database.service.ts', () => ({
	DatabaseService: { getSession: vi.fn(), updateSession: vi.fn() }
}));

vi.mock('#lib/stores/conversations/index.svelte.ts', () => ({
	conversationsStore: { applyConversationUpdate: vi.fn() }
}));

import { DatabaseService } from '#lib/services/database.service.ts';
import { SessionMetadataService } from '#lib/services/session-metadata.service.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import type { DatabaseSession } from '#lib/types/database.js';

const getSessionMock = vi.mocked(DatabaseService.getSession);
const updateSessionMock = vi.mocked(DatabaseService.updateSession);
const applyUpdateMock = vi.mocked(conversationsStore.applyConversationUpdate);

function session(overrides: Partial<DatabaseSession> = {}): DatabaseSession {
	return {
		currNode: 'node-1',
		id: 'session-1',
		lastModified: 1000,
		title: 'Untitled',
		...overrides
	};
}

beforeEach(() => {
	getSessionMock.mockReset();
	updateSessionMock.mockReset();
	applyUpdateMock.mockReset();
	getSessionMock.mockResolvedValue(session());
	updateSessionMock.mockResolvedValue(undefined);
});

describe('update_session', () => {
	it('writes the summary of the session the turn is in', async () => {
		const result = await SessionMetadataService.executeTool(
			{ summary: 'Migrating the sidebar to session metadata' },
			'session-1'
		);

		expect(result.isError).toBe(false);
		expect(updateSessionMock).toHaveBeenCalledWith('session-1', {
			summary: 'Migrating the sidebar to session metadata'
		});
		// the sidebar and the header read the row back from the store
		expect(applyUpdateMock).toHaveBeenCalledWith('session-1', {
			summary: 'Migrating the sidebar to session metadata'
		});
	});

	it('edits another session when one is named', async () => {
		await SessionMetadataService.executeTool(
			{ session_id: 'other', summary: 'Trip prep' },
			'session-1'
		);

		expect(getSessionMock).toHaveBeenCalledWith('other');
		expect(updateSessionMock).toHaveBeenCalledWith('other', { summary: 'Trip prep' });
	});

	it('writes both fields in one call and reports them', async () => {
		const result = await SessionMetadataService.executeTool(
			{ summary: 'A trip', title: 'Trip prep' },
			'session-1'
		);

		expect(updateSessionMock).toHaveBeenCalledWith('session-1', {
			summary: 'A trip',
			title: 'Trip prep'
		});
		expect(result.content).toContain('title');
		expect(result.content).toContain('summary');
	});

	it('clears the summary with an empty string', async () => {
		await SessionMetadataService.executeTool({ summary: '   ' }, 'session-1');

		expect(updateSessionMock).toHaveBeenCalledWith('session-1', { summary: '' });
	});

	it('refuses a title that is empty after trimming', async () => {
		const result = await SessionMetadataService.executeTool({ title: '  ' }, 'session-1');

		expect(result.isError).toBe(true);
		expect(updateSessionMock).not.toHaveBeenCalled();
	});

	it('refuses a call that changes nothing', async () => {
		const result = await SessionMetadataService.executeTool({}, 'session-1');

		expect(result.isError).toBe(true);
		expect(updateSessionMock).not.toHaveBeenCalled();
	});

	it('refuses a session that does not exist', async () => {
		getSessionMock.mockResolvedValue(undefined);

		const result = await SessionMetadataService.executeTool(
			{ session_id: 'gone', summary: 'x' },
			'session-1'
		);

		expect(result.isError).toBe(true);
		expect(result.content).toContain('not found');
		expect(updateSessionMock).not.toHaveBeenCalled();
	});

	it('refuses to guess a session outside a chat', async () => {
		const result = await SessionMetadataService.executeTool({ summary: 'x' }, undefined);

		expect(result.isError).toBe(true);
		expect(updateSessionMock).not.toHaveBeenCalled();
	});

	it('refuses a summary past the limit rather than truncating it', async () => {
		const result = await SessionMetadataService.executeTool({ summary: 'x'.repeat(500) }, 's');

		expect(result.isError).toBe(true);
		expect(updateSessionMock).not.toHaveBeenCalled();
	});
});
