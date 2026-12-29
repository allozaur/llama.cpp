import ChatScreenServerError from '#lib/components/app/chat/ChatScreen/ChatScreenServerError.svelte';
import {
	AGENT_STATUS_TEXT,
	ENVIRONMENT_SWITCH_NOTICE_DELAY_MS,
	HTTP_STATUS
} from '#lib/constants/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { serverStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { tick } from 'svelte';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

it('shows agent status above the form until connected, with server alerts taking priority', async () => {
	const mode = vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	const { connected, failure } = serverSessions;
	const { status } = serverStore;

	try {
		serverSessions.connected = false;
		serverSessions.failure = '';
		const { container } = render(ChatScreenServerError);

		expect(container.textContent).toContain(AGENT_STATUS_TEXT.CONNECTING);

		serverStore.status = HTTP_STATUS.SERVICE_UNAVAILABLE;
		await tick();
		expect(container.textContent).not.toContain(AGENT_STATUS_TEXT.CONNECTING);

		serverStore.status = null;
		serverSessions.failure = 'offline';
		await tick();
		expect(container.textContent).toContain(AGENT_STATUS_TEXT.UNAVAILABLE('offline'));

		serverSessions.connected = true;
		await tick();
		expect(container.textContent?.trim()).toBe('');
	} finally {
		mode.mockRestore();
		serverStore.status = status;
		Object.assign(serverSessions, { connected, failure });
	}
});

it('waits for the latest environment switch before showing the connection notice', async () => {
	const mode = vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);

	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

	try {
		const { container } = render(ChatScreenServerError);

		serverSessions.reset();
		vi.advanceTimersByTime(ENVIRONMENT_SWITCH_NOTICE_DELAY_MS - 1);
		await tick();
		expect(container.textContent?.trim()).toBe('');

		serverSessions.reset();
		vi.advanceTimersByTime(1);
		await tick();
		expect(container.textContent?.trim()).toBe('');

		vi.advanceTimersByTime(ENVIRONMENT_SWITCH_NOTICE_DELAY_MS - 1);
		await tick();
		expect(container.textContent).toContain(AGENT_STATUS_TEXT.CONNECTING);

		serverSessions.reset();
		serverSessions.failure = 'offline';
		await tick();
		expect(container.textContent).toContain(AGENT_STATUS_TEXT.UNAVAILABLE('offline'));

		serverSessions.list([]);
		vi.advanceTimersByTime(ENVIRONMENT_SWITCH_NOTICE_DELAY_MS);
		await tick();
		expect(container.textContent?.trim()).toBe('');
	} finally {
		vi.useRealTimers();
		mode.mockRestore();
	}
});
