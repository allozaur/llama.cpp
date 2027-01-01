import '../../src/app.css';
import ChatScreenTestWrapper from './components/ChatScreenTestWrapper.svelte';
import ChatFormBackgroundTasksList from '#lib/components/app/chat/ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTasksList.svelte';
import { BackgroundTaskStatus, SessionMethod } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { backgroundTasksStore, chatCanvasStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const tasks = [1, 2].map((id) => ({
	command: 'run-test ' + id,
	cwd: '/tmp',
	description: 'Test ' + id,
	id,
	started_at: id,
	status: BackgroundTaskStatus.RUNNING
}));

afterEach(() => {
	serverSessions.tasksListener?.('', []);
	vi.restoreAllMocks();
});

it('streams only the selected side panel task while its canvas tab is active', async () => {
	const read = vi
		.spyOn(serverSessions.client, 'request')
		.mockResolvedValueOnce({ next: 3, output: 'one' })
		.mockResolvedValueOnce({ next: 6, output: 'two' });
	const stop = vi.spyOn(backgroundTasksStore, 'stop').mockResolvedValue();
	const update = () => serverSessions.tasksListener?.('active', tasks);

	await page.viewport(1440, 900);
	render(ChatScreenTestWrapper, { canvas: true });
	update();
	const { container } = render(ChatFormBackgroundTasksList, { compact: true });

	await expect.element(page.getByRole('button', { exact: true, name: 'Test 1' })).toBeVisible();
	expect(container.textContent).not.toContain('run-test');
	expect(container.querySelector('pre')).toBeNull();
	await page.getByRole('button', { name: 'Stop task' }).first().click();
	expect(stop).toHaveBeenCalledWith(2);
	expect(read).not.toHaveBeenCalled();
	await page.getByRole('button', { exact: true, name: 'Test 1' }).click();
	const panel = page.getByRole('complementary', { name: 'Canvas' });
	const terminal = panel.getByRole('tabpanel', { name: 'Test 1' });

	await expect.element(terminal.getByText('one', { exact: true })).toBeVisible();
	expect(terminal.element().textContent).toContain('run-test 1');
	expect(read).toHaveBeenCalledWith(SessionMethod.TASK_OUTPUT, {
		from: 0,
		id: 1,
		session: 'active'
	});
	update();
	await expect.element(terminal.getByText('onetwo', { exact: true })).toBeVisible();
	expect(read).toHaveBeenLastCalledWith(SessionMethod.TASK_OUTPUT, {
		from: 3,
		id: 1,
		session: 'active'
	});
	await page.getByRole('button', { exact: true, name: 'Test 1' }).click();
	await expect.element(panel.getByRole('tab', { name: 'Test 1' })).toBeVisible();
	expect(panel.getByRole('tab').all()).toHaveLength(1);
	chatCanvasStore.openVisual({ html: '<p>Hello</p>', id: 'first', title: 'Preview' });
	await expect.element(panel.getByRole('tabpanel', { name: 'Preview' })).toBeVisible();
	expect(panel.element().querySelector('pre')).toBeNull();
	update();
	expect(read).toHaveBeenCalledTimes(2);
	read.mockResolvedValueOnce({ next: 7, output: '!' });
	await panel.getByRole('button', { name: 'Open canvas tab' }).click();
	await page
		.getByRole('dialog', { name: 'Open canvas tab' })
		.getByRole('button', { exact: true, name: 'Test 1' })
		.click();
	await expect.element(terminal.getByText('onetwo!', { exact: true })).toBeVisible();
	expect(panel.getByRole('tab').all()).toHaveLength(2);
	serverSessions.tasksListener?.('active', []);
	await expect.element(terminal.getByText('Ended')).toBeVisible();
	await expect.element(terminal.getByText('onetwo!', { exact: true })).toBeVisible();
	await panel.getByRole('button', { name: 'Close tab Test 1' }).click();
	await expect.element(panel.getByRole('tabpanel', { name: 'Preview' })).toBeVisible();
	await panel.getByRole('button', { name: 'Close tab Preview' }).click();
	await expect.element(panel).not.toBeInTheDocument();
	update();
	expect(read).toHaveBeenCalledTimes(3);
});

it('opens running tasks from the phone and reads only the selected terminal', async () => {
	await page.viewport(390, 844);
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	const read = vi
		.spyOn(serverSessions.client, 'request')
		.mockResolvedValue({ next: 3, output: 'log' });

	try {
		render(ChatScreenTestWrapper, { canvas: true });
		render(ChatScreenTestWrapper);
		serverSessions.tasksListener?.('active', tasks);
		await page.getByRole('button', { name: '2 background tasks' }).click();
		const drawer = page.getByRole('dialog', { name: 'Canvas' });

		await expect.element(drawer.getByRole('tabpanel', { name: 'Test 2' })).toBeVisible();
		await expect.element(drawer.getByText('log', { exact: true })).toBeVisible();
		expect(read).toHaveBeenCalledTimes(1);
		await drawer.getByRole('tab', { name: 'Test 1' }).click();
		await expect.element(drawer.getByRole('tabpanel', { name: 'Test 1' })).toBeVisible();
		expect(read).toHaveBeenLastCalledWith(SessionMethod.TASK_OUTPUT, {
			from: 0,
			id: 1,
			session: 'active'
		});
		await drawer.getByRole('button', { name: 'Close tab Test 2' }).click();
		await expect.element(drawer.getByRole('tabpanel', { name: 'Test 1' })).toBeVisible();
		await drawer.getByRole('button', { name: 'Hide canvas' }).click();
		await expect.element(drawer).not.toBeInTheDocument();
		serverSessions.tasksListener?.('active', tasks);
		expect(read).toHaveBeenCalledTimes(2);
	} finally {
		await page.viewport(1280, 900);
	}
});
