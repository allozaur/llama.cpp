import '../../src/app.css';
import ChatFormBackgroundTasksList from '#lib/components/app/chat/ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTasksList.svelte';
import { BackgroundTaskStatus, SessionMethod } from '#lib/enums/index.ts';
import { backgroundTasksStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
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

it('streams only the selected side panel task while its dialog is open', async () => {
	const read = vi
		.spyOn(serverSessions.client, 'request')
		.mockResolvedValueOnce({ next: 3, output: 'one' })
		.mockResolvedValueOnce({ next: 6, output: 'two' });
	const stop = vi.spyOn(backgroundTasksStore, 'stop').mockResolvedValue();
	const update = () => serverSessions.tasksListener?.('active', tasks);

	update();
	const { container } = render(ChatFormBackgroundTasksList, { compact: true });

	await expect.element(page.getByRole('button', { name: 'Test 1' })).toBeVisible();
	expect(container.textContent).not.toContain('run-test');
	expect(container.querySelector('pre')).toBeNull();
	await page.getByRole('button', { name: 'Stop task' }).first().click();
	expect(stop).toHaveBeenCalledWith(2);
	expect(read).not.toHaveBeenCalled();
	await page.getByRole('button', { name: 'Test 1' }).click();
	const dialog = page.getByRole('dialog', { name: 'Test 1' });

	await expect.element(dialog.getByText('one', { exact: true })).toBeVisible();
	expect(dialog.element().textContent).toContain('run-test 1');
	expect(read).toHaveBeenCalledWith(SessionMethod.TASK_OUTPUT, {
		from: 0,
		id: 1,
		session: 'active'
	});
	update();
	await expect.element(dialog.getByText('onetwo', { exact: true })).toBeVisible();
	expect(read).toHaveBeenLastCalledWith(SessionMethod.TASK_OUTPUT, {
		from: 3,
		id: 1,
		session: 'active'
	});
	await userEvent.keyboard('{Escape}');
	await expect.element(dialog).not.toBeInTheDocument();
	update();
	expect(read).toHaveBeenCalledTimes(2);
});
