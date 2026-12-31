import { SessionMethod } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('#lib/utils/navigation.ts', () => ({ goto: vi.fn() }));
const source = { currNode: 'last', id: 'a', lastModified: 1, name: 'Source', server: true };

afterEach(() => {
	serverSessions.active = null;
	serverSessions.conversations = [];
	serverSessions.setToolPolicy('copy', null);
	vi.restoreAllMocks();
});
it('forks from the selected record and keeps the original session intact', async () => {
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	serverSessions.active = { ...source, disabledTools: ['exec_shell_command'] };
	const request = vi.spyOn(serverSessions.client, 'request').mockResolvedValue({
		head: 'new',
		id: 'copy',
		model: 'test',
		status: 'idle',
		title: 'Copy',
		updated: 2
	});

	expect(
		await conversationsStore.forkConversation('early', { includeAttachments: false, name: 'Copy' })
	).toBe('copy');
	expect(request).toHaveBeenCalledWith(SessionMethod.FORK, {
		head: 'early',
		include_attachments: false,
		session: 'a',
		title: 'Copy'
	});
	expect(serverSessions.active.currNode).toBe('last');
	expect(serverSessions.conversations[0].disabledTools).toEqual(['exec_shell_command']);
});
it('excludes file parts from session shares without changing the saved history', async () => {
	const content = [
		{ text: 'hello' },
		{ text: '\n\n--- PDF File: report ---\nprivate' },
		{ image_url: { url: 'private' } }
	];

	vi.spyOn(serverSessions.client, 'request').mockResolvedValue([
		{ id: 'last', message: { content, role: 'user' }, parent: '' }
	]);
	const result = await serverSessions.exported(source, serverSessions.client, true);

	expect(result?.messages[0].content).toBe('hello');
	expect(content).toHaveLength(3);
});
