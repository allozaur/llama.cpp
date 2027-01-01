// Field updates to the active conversation must keep the object identity
// stable: effects that track the identity ( the chat screen's sibling-info
// refresh ) refire on every identity change, which used to trigger a full
// message refetch on every send and tool result.

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/services/database.service.ts', () => ({
	DatabaseService: {
		getConversation: vi.fn(),
		getConversationMessages: vi.fn(),
		updateConversation: vi.fn(),
		updateCurrentNode: vi.fn()
	}
}));

import { DatabaseService } from '#lib/services/database.service.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { groupsStore } from '#lib/stores/groups.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import type { DatabaseConversation, DatabaseMessage } from '#lib/types/database.js';

const getConversationMock = vi.mocked(DatabaseService.getConversation);
const getMessagesMock = vi.mocked(DatabaseService.getConversationMessages);
const updateCurrentNodeMock = vi.mocked(DatabaseService.updateCurrentNode);

function makeConversation(overrides: Partial<DatabaseConversation> = {}): DatabaseConversation {
	return {
		currNode: 'node-1',
		id: 'conv-1',
		lastModified: 1000,
		name: 'conversation',
		...overrides
	};
}

async function loadActive(conversation: DatabaseConversation, messages: DatabaseMessage[]) {
	getConversationMock.mockResolvedValue(conversation);
	getMessagesMock.mockResolvedValue(messages);

	expect(await conversationsStore.loadConversation(conversation.id)).toBe(true);
}

beforeEach(() => {
	getConversationMock.mockReset();
	getMessagesMock.mockReset();
	updateCurrentNodeMock.mockReset();
	updateCurrentNodeMock.mockResolvedValue(undefined);
	vi.mocked(DatabaseService.updateConversation).mockReset();
	vi.mocked(DatabaseService.updateConversation).mockResolvedValue(undefined);
});

describe('active conversation identity', () => {
	it('hands the load read off exactly once', async () => {
		await loadActive(makeConversation(), []);

		expect(conversationsStore.consumeLastLoadedMessages('conv-1')).toEqual([]);
		// a second consume is a miss: branch actions must fall back to a refetch
		expect(conversationsStore.consumeLastLoadedMessages('conv-1')).toBeNull();
	});

	it('writes currNode in place on updateCurrentNode', async () => {
		await loadActive(makeConversation(), []);
		const before = conversationsStore.activeConversation;

		await conversationsStore.updateCurrentNode('node-2');

		expect(conversationsStore.activeConversation).toBe(before);
		expect(conversationsStore.activeConversation?.currNode).toBe('node-2');
	});

	it('does not fail when the conversation closes during the updateCurrentNode write', async () => {
		await loadActive(makeConversation(), []);
		updateCurrentNodeMock.mockImplementation(async () => {
			conversationsStore.clearActiveConversation();
		});

		await expect(conversationsStore.updateCurrentNode('node-2')).resolves.toBeUndefined();

		expect(updateCurrentNodeMock).toHaveBeenCalledWith('conv-1', 'node-2');
		expect(conversationsStore.activeConversation).toBeNull();
	});

	it('leaves another conversation alone when it opens during the updateCurrentNode write', async () => {
		await loadActive(makeConversation(), []);
		updateCurrentNodeMock.mockImplementation(async () => {
			await loadActive(makeConversation({ currNode: 'other-node', id: 'conv-2' }), []);
		});

		await conversationsStore.updateCurrentNode('node-2');

		expect(updateCurrentNodeMock).toHaveBeenCalledWith('conv-1', 'node-2');
		expect(conversationsStore.activeConversation?.id).toBe('conv-2');
		expect(conversationsStore.activeConversation?.currNode).toBe('other-node');
	});

	it('writes renamed and pinned fields in place on applyConversationUpdate', async () => {
		await loadActive(makeConversation(), []);
		const before = conversationsStore.activeConversation;

		conversationsStore.applyConversationUpdate('conv-1', { name: 'renamed', pinned: true });

		expect(conversationsStore.activeConversation).toBe(before);
		expect(conversationsStore.activeConversation?.name).toBe('renamed');
		expect(conversationsStore.activeConversation?.pinned).toBe(true);
	});

	it('writes lastModified in place on updateConversationTimestamp', async () => {
		await loadActive(makeConversation(), []);
		const before = conversationsStore.activeConversation;

		conversationsStore.updateConversationTimestamp('conv-1');

		expect(conversationsStore.activeConversation).toBe(before);
		expect(conversationsStore.activeConversation?.lastModified).toBeGreaterThan(1000);
	});
});

vi.mock('#lib/utils/navigation.ts', () => ({ goto: vi.fn() }));

it('carries the group into the first session creation and clears it for the next chat', async () => {
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	vi.spyOn(groupsStore, 'get').mockImplementation((id) =>
		id === 'g1' ? { createdAt: 0, id, name: 'Research', updatedAt: 0 } : undefined
	);
	const create = vi.spyOn(serverSessions, 'create').mockResolvedValue('new-session');

	vi.spyOn(serverSessions, 'setToolPolicy').mockImplementation(() => {});

	try {
		await conversationsStore.openNewChat({ groupId: 'g1', inNewTab: true });
		conversationsStore.clearActiveConversation();
		await conversationsStore.createConversation('First message');
		expect(create.mock.calls[0]?.[3]?.group).toBe('Research');
		expect(conversationsStore.preferences.pendingGroupId).toBeNull();

		await conversationsStore.openNewChat({ groupId: 'g1' });
		await conversationsStore.openNewChat();
		await conversationsStore.createConversation('Another message');
		expect(create.mock.calls[1]?.[3]?.group).toBeUndefined();
	} finally {
		vi.restoreAllMocks();
	}
});
