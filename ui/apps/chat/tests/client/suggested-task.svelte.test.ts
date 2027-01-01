import '../../src/app.css';
import SessionPreview from '#lib/components/app/chat/ChatMessages/ChatMessage/ChatMessageAssistant/SessionPreview.svelte';
import SuggestedTask from '#lib/components/app/chat/ChatMessages/ChatMessage/ChatMessageAssistant/SuggestedTask.svelte';
import ChatMessageSynthetic from '#lib/components/app/chat/ChatMessages/ChatMessage/ChatMessageSynthetic.svelte';
import SessionHandoff from '#lib/components/app/chat/ChatMessages/SessionHandoff.svelte';
import { SessionMethod, ToolSource } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { chatActivityStore } from '#lib/stores/chat/activity.svelte.ts';
import { draftMessagesStore } from '#lib/stores/chat/drafts.svelte.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { chatStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { toolsStore } from '#lib/stores/tools.svelte.ts';
import type { DatabaseMessage } from '#lib/types/index.ts';
import { goto } from '#lib/utils/navigation.ts';
import { startedSessions, suggestedTasks } from '#lib/utils/suggested-tasks.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
vi.mock('#lib/utils/navigation.ts', () => ({ goto: vi.fn(async () => {}) }));
const task = { id: 'result', prompt: 'Run tests', title: 'Review the changes' };
const session = 'parent';

beforeEach(() => {
	localStorage.removeItem('LlamaUi.suggestion.parent.result');
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	serverSessions.active = {
		currNode: 'last',
		id: session,
		lastModified: 1,
		name: 'Original',
		server: true
	};
});
afterEach(() => {
	serverSessions.active = null;
	serverSessions.conversations = [];
	serverSessions.setToolPolicy('child', null);
	vi.restoreAllMocks();
});
it('requires a matching suggest_task call and result', () => {
	const rows = [
		{
			role: 'assistant',
			toolCalls: JSON.stringify([{ function: { name: 'suggest_task' }, id: 'call' }])
		},
		{
			content: JSON.stringify({ suggested_task: task }),
			id: 'result',
			role: 'tool',
			toolCallId: 'call'
		}
	] as DatabaseMessage[];

	expect(suggestedTasks(rows)).toEqual([task]);
	expect(suggestedTasks(rows.slice(1))).toEqual([]);
	rows[1].content = 'Error: cancelled';
	expect(suggestedTasks(rows)).toEqual([]);
	expect(toolsStore.getToolKey(ToolSource.SERVER, 'search_sessions')).toBe('server:search_chat');
});
it('starts exactly one child with edited instructions and no automatic action', async () => {
	const request = vi
		.spyOn(serverSessions.client, 'request')
		.mockResolvedValueOnce({
			head: '',
			id: 'child',
			kind: 'subsession',
			model: 'test',
			parent_id: session,
			parent_message_id: task.id,
			status: 'idle',
			title: task.title,
			updated: 1
		})
		.mockResolvedValue({});

	render(SuggestedTask, { session, task });
	expect(request).not.toHaveBeenCalled();
	await page.getByText('Options').click();
	await page.getByLabelText('Task instructions').fill('Review the tests');
	await page.getByLabelText('Task context').fill('Read only');
	await page.getByText('Start session').click();
	await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
	expect(request).toHaveBeenNthCalledWith(1, SessionMethod.CREATE, {
		kind: 'subsession',
		parent_id: session,
		parent_message_id: task.id,
		title: task.title
	});
	expect(request).toHaveBeenNthCalledWith(
		2,
		SessionMethod.SEND,
		expect.objectContaining({
			content: 'Review the tests\n\nContext:\nRead only',
			session: 'child'
		})
	);
	expect(goto).not.toHaveBeenCalled();
	await expect.element(page.getByText('Open sub-session')).toBeVisible();
	await page.getByText('Open sub-session').click();
	expect(goto).toHaveBeenCalledTimes(1);
});
it('runs here without creating a session', async () => {
	const request = vi.spyOn(serverSessions.client, 'request').mockResolvedValue({});

	render(SuggestedTask, { session, task });
	await page.getByText('Do it here').click();
	expect(request).toHaveBeenCalledExactlyOnceWith(
		SessionMethod.SEND,
		expect.objectContaining({ content: task.prompt, session })
	);
});
it('dismisses without running', async () => {
	const run = vi.spyOn(conversationsStore, 'runSuggestedTask');
	const view = render(SuggestedTask, { session, task });

	await page.getByRole('button', { name: 'Dismiss suggested task' }).click();
	expect(view.container.textContent?.trim()).toBe('');
	expect(run).not.toHaveBeenCalled();
});

it('preserves the prompt in the child if sending fails', async () => {
	vi.spyOn(serverSessions.client, 'request')
		.mockResolvedValueOnce({
			head: '',
			id: 'child',
			model: 'test',
			status: 'idle',
			title: task.title,
			updated: 1
		})
		.mockRejectedValueOnce(new Error('Offline'));
	await conversationsStore.runSuggestedTask(session, task.title, task.prompt, true);
	expect(draftMessagesStore.getDraftMessage('child').message).toBe(task.prompt);
	draftMessagesStore.clearDraftMessage('child');
});
it('keeps the task actions inside a narrow chat', async () => {
	await page.viewport(320, 780);
	const view = render(SuggestedTask, {
		session,
		task: { ...task, prompt: 'A long prompt with a workspace path ' + '/long'.repeat(60) }
	});

	view.container.style.paddingInline = '16px';
	const card = view.getByRole('region', { name: 'Suggested task' }).element();
	const options = view.getByRole('button', { name: 'Options' }).element();
	const start = view.getByRole('button', { name: 'Start session' }).element();

	expect(options.getBoundingClientRect().top).toBe(start.getBoundingClientRect().top);

	expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
	expect(card.getBoundingClientRect().right).toBeLessThanOrEqual(304);
	await page.viewport(1280, 900);
});

it('matches only the actual child returned by create_subsession', () => {
	const rows = [
		{
			content: '',
			convId: session,
			id: 'a',
			role: 'assistant',
			toolCalls: JSON.stringify([
				{ function: { arguments: JSON.stringify(task), name: 'create_subsession' }, id: 'call' }
			])
		},
		{
			content: JSON.stringify({ parent_id: session, session_id: 'child', title: task.title }),
			id: 'r',
			role: 'tool',
			toolCallId: 'call'
		}
	] as DatabaseMessage[];

	expect(startedSessions(rows.slice(0, 1))[0].title).toBe(task.title);
	expect(startedSessions(rows)[0]).toMatchObject({ callId: 'call', session: 'child' });
	rows[0].convId = 'fork';
	expect(startedSessions(rows)).toEqual([]);
});
it('shows a parent link and collapsible context', async () => {
	serverSessions.conversations = [serverSessions.active!];
	render(SessionHandoff, {
		message: {
			content: 'Check tests\n\nContext:\nRead only',
			timestamp: Date.now()
		} as DatabaseMessage,
		session: { ...serverSessions.active!, id: 'child', parentSessionId: session }
	});
	await expect.element(page.getByText('Check tests')).toBeVisible();
	await expect.element(page.getByText('Read only')).not.toBeVisible();
	await page.getByText('Context', { exact: true }).click();
	await expect.element(page.getByText('Read only')).toBeVisible();
	await page.getByRole('button', { name: 'Original' }).click();
	expect(goto).toHaveBeenCalled();
});

it('links a manual start to its descendant and shows the initial task until a summary arrives', async () => {
	const root = serverSessions.active!;

	serverSessions.conversations = [
		root,
		{ ...root, id: 'middle', parentSessionId: root.id },
		{ ...root, id: 'leaf', name: 'Review styles', parentSessionId: 'middle' }
	];
	render(ChatMessageSynthetic, {
		message: {
			content:
				'User started a sub-session. Context only.\n' +
				JSON.stringify({ source: 'leaf', task: 'Review CSS' }),
			convId: root.id,
			isSynthetic: true
		} as DatabaseMessage
	});
	await expect.element(page.getByText('Review CSS')).toBeVisible();
	serverSessions.conversations[2].summary = 'Styles checked';
	await expect.element(page.getByText('Styles checked')).toBeVisible();
	await page.getByRole('button', { name: /Review styles/ }).click();
	expect(goto).toHaveBeenCalledWith(expect.stringContaining('leaf'));
});

it('stops only the running child from its preview and still opens the idle card', async () => {
	const child = {
		...serverSessions.active!,
		id: 'preview-child',
		name: 'Check styles',
		parentSessionId: session
	};
	const stop = vi.spyOn(chatStore, 'stopGenerationForChat').mockResolvedValue();
	const control = page.getByRole('button', { name: 'Stop generation' });

	vi.mocked(goto).mockClear();
	render(SessionPreview, { child });
	await expect.element(control).not.toBeInTheDocument();

	try {
		chatActivityStore.markLocal(child.id);
		await control.click();
		expect(stop).toHaveBeenCalledExactlyOnceWith(child.id);
		expect(goto).not.toHaveBeenCalled();
	} finally {
		chatActivityStore.localEnded(child.id);
	}

	await expect.element(control).not.toBeInTheDocument();
	await page.getByRole('button', { name: child.name }).click();
	expect(goto).toHaveBeenCalledWith(expect.stringContaining(child.id));
});
