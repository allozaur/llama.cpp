// Field updates to the active conversation must keep the object identity
// stable: effects that track the identity ( the chat screen's sibling-info
// refresh ) refire on every identity change, which used to trigger a full
// message refetch on every send and tool result.

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@ggml-org/llama-ui/chat/services/database.service.ts', () => ({
	DatabaseService: {
		getSession: vi.fn(),
		getSessionMessages: vi.fn(),
		updateCurrentNode: vi.fn(),
		updateSession: vi.fn()
	}
}));

import { DatabaseService } from '@ggml-org/llama-ui/chat/services/database.service.ts';
import { conversationsStore } from '@ggml-org/llama-ui/chat/stores/conversations/index.svelte.ts';
import type { DatabaseMessage, DatabaseSession } from '@ggml-org/llama-ui/chat/types/database.js';

const getConversationMock = vi.mocked(DatabaseService.getSession);
const getMessagesMock = vi.mocked(DatabaseService.getSessionMessages);
const updateCurrentNodeMock = vi.mocked(DatabaseService.updateCurrentNode);

function makeConversation(overrides: Partial<DatabaseSession> = {}): DatabaseSession {
	return {
		currNode: 'node-1',
		id: 'conv-1',
		lastModified: 1000,
		title: 'conversation',
		...overrides
	};
}

async function loadActive(conversation: DatabaseSession, messages: DatabaseMessage[]) {
	getConversationMock.mockResolvedValue(conversation);
	getMessagesMock.mockResolvedValue(messages);

	expect(await conversationsStore.loadConversation(conversation.id)).toBe(true);
}

beforeEach(() => {
	getConversationMock.mockReset();
	getMessagesMock.mockReset();
	updateCurrentNodeMock.mockReset();
	updateCurrentNodeMock.mockResolvedValue(undefined);
	vi.mocked(DatabaseService.updateSession).mockReset();
	vi.mocked(DatabaseService.updateSession).mockResolvedValue(undefined);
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

		conversationsStore.applyConversationUpdate('conv-1', { pinned: true, title: 'renamed' });

		expect(conversationsStore.activeConversation).toBe(before);
		expect(conversationsStore.activeConversation?.title).toBe('renamed');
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
