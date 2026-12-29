import ChatMessages from '#lib/components/app/chat/ChatMessages/ChatMessages.svelte';
import { MessageRole, MessageType } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import type { DatabaseMessage } from '#lib/types/index.ts';
import { tick } from 'svelte';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

const output = '<background-result kind="shell" id="1" exit_code="0">\nlog\n</background-result>';

it('keeps shell notifications out of the transcript without hiding user text or other notes', async () => {
	const note: DatabaseMessage = {
		children: [],
		content: output,
		convId: 'session',
		id: 'notification',
		isSynthetic: true,
		parent: null,
		role: MessageRole.USER,
		timestamp: 1,
		type: MessageType.TEXT
	};
	const messages = [
		{ ...note, id: 'steer', isSynthetic: false },
		note,
		{ ...note, content: 'Other note', id: 'other' }
	];
	const { container } = render(ChatMessages, { messages });

	await tick();
	expect(container.querySelectorAll('.chat-message')).toHaveLength(2);
	expect(container.textContent).toContain('Other note');
	expect(container.querySelectorAll('.chat-message:not(.chat-message--synthetic)')).toHaveLength(1);
});

it('only offers steering controls for user input when a shell job finishes', async () => {
	const mode = vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);

	serverSessions.active = { currNode: null, id: 'session', lastModified: 1, name: 'Session' };
	try {
		for (const synthetic of [true, false]) {
			serverSessions.event({
				data: {
					delivery: 'steer',
					id: synthetic ? 1 : 2,
					message: { content: synthetic ? output : 'Check commits', role: MessageRole.USER },
					synthetic
				},
				type: 'inbox_added'
			});
		}
		const { container } = render(ChatMessages);

		await tick();
		expect(container.textContent).toContain('Check commits');
		expect(container.textContent).not.toContain('background-result');
	} finally {
		serverSessions.active = null;
		serverSessions.inbox = [];
		mode.mockRestore();
	}
});
