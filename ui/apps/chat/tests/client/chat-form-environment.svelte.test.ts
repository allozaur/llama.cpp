import '../../src/app.css';
import ChatFormTestWrapper from './components/ChatFormTestWrapper.svelte';
import ChatScreenTestWrapper from './components/ChatScreenTestWrapper.svelte';
import { SETTINGS_KEYS } from '#lib/constants/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { chatSidePanelStore, conversationsStore, settingsStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { tick } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

afterEach(() => vi.restoreAllMocks());

it('shows the folder before tools arrive and keeps the composer steady during a switch', async () => {
	await page.viewport(1280, 900);
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	const available = vi
		.spyOn(conversationsStore.preferences, 'hasEnabledCwdTools')
		.mockReturnValue(false);
	const previous = serverSessions.tools;

	try {
		serverSessions.tools = undefined;
		const screen = render(ChatScreenTestWrapper, { showCenteredEmpty: true });
		const folder = screen.getByRole('button', { name: 'Add folder' });
		const form = screen.container.querySelector<HTMLElement>('.chat-form-surface')!;

		await expect.element(folder).toBeVisible();
		const trigger = folder.element();
		const opacity = getComputedStyle(form).opacity;

		available.mockReturnValue(true);
		serverSessions.tools = [];
		conversationsStore.switchingMode = true;
		await tick();
		expect(folder.element()).toBe(trigger);
		expect(form.closest('[inert]')).not.toBeNull();
		expect(getComputedStyle(form).opacity).toBe(opacity);
		conversationsStore.switchingMode = false;
		await tick();
		expect(form.closest('[inert]')).toBeNull();
	} finally {
		conversationsStore.switchingMode = false;
		serverSessions.tools = previous;
	}
});

it('hides the environment picker after the first send and keeps the working directory editable', async () => {
	await page.viewport(1280, 900);
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	vi.spyOn(chatSidePanelStore, 'conversationId', 'get').mockReturnValue(undefined);
	vi.spyOn(conversationsStore.preferences, 'hasEnabledCwdTools').mockReturnValue(true);
	const state = $state({ sent: false });

	vi.spyOn(conversationsStore, 'activeConversation', 'get').mockImplementation(() =>
		state.sent ? { currNode: null, id: 'c', lastModified: 1, name: 'Chat' } : null
	);
	const screen = render(ChatFormTestWrapper);
	const picker = screen.getByRole('button', { name: /^Environment:/ });
	const folder = screen.getByRole('button', { name: 'Add folder' });

	await expect.element(picker).toBeVisible();
	picker.element().focus();
	await userEvent.tab();
	await expect.element(folder).toHaveFocus();
	state.sent = true;
	await tick();
	await expect.element(picker).not.toBeInTheDocument();
	await expect.element(folder).toBeEnabled();
});

it('keeps the worktree switch with recent folders and out of the environment menu', async () => {
	await page.viewport(1280, 900);
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	vi.spyOn(agentMode, 'home', 'get').mockReturnValue(true);
	vi.spyOn(chatSidePanelStore, 'conversationId', 'get').mockReturnValue(undefined);
	vi.spyOn(conversationsStore.preferences, 'hasEnabledCwdTools').mockReturnValue(true);
	const update = vi.spyOn(settingsStore, 'updateConfig').mockImplementation(() => {});
	const previous = serverSessions.conversations;

	try {
		serverSessions.conversations = ['a', 'b'].map((id) => ({
			currNode: null,
			cwd: '/src/project',
			id,
			lastModified: 1,
			name: id
		}));
		const screen = render(ChatFormTestWrapper);

		await screen.getByRole('button', { name: 'Add folder' }).click();
		await expect.element(page.getByPlaceholder('Choose working folder')).toBeVisible();
		await expect.element(page.getByText('Recent folders')).toBeVisible();
		const form = screen.container.querySelector<HTMLElement>('.chat-form-surface')!;
		const panel = document.querySelector<HTMLElement>('[data-slot="popover-content"]')!;

		await expect.poll(() => panel.offsetWidth).toBe(form.offsetWidth);
		await expect.element(page.getByText('project', { exact: true })).toBeVisible();
		await page.getByRole('switch', { name: 'Worktree' }).click();
		expect(update).toHaveBeenCalledWith(
			SETTINGS_KEYS.AGENTIC_USE_WORKTREE_FOR_CWD,
			!settingsStore.config[SETTINGS_KEYS.AGENTIC_USE_WORKTREE_FOR_CWD]
		);
		const height = panel.offsetHeight;

		page.getByText('project', { exact: true }).element().closest('button')!.click();
		await tick();
		expect(panel.textContent).toContain('Recent folders');
		expect(panel.offsetHeight).toBe(height);
		await expect.element(page.getByText('Recent folders')).not.toBeInTheDocument();
		await screen.getByRole('button', { name: /^Environment:/ }).click();
		await expect.element(page.getByText('Runs on')).toBeVisible();
		await expect.element(page.getByText('Worktree')).not.toBeInTheDocument();
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByText('Runs on')).not.toBeInTheDocument();
	} finally {
		serverSessions.conversations = previous;
	}
});

it('explains pairing and distinguishes a server address from a computer link', async () => {
	agentServers.adding = true;
	try {
		render(ChatFormTestWrapper);
		await expect.element(page.getByText('llama agent')).toBeVisible();
		await expect.element(page.getByText('Settings > Remote Control')).toBeVisible();
		await expect.element(page.getByText('Pair a device > Computer')).toBeVisible();
		const input = page.getByRole('textbox', { name: 'Pairing link or address' });

		await input.fill('http://example.test');
		await expect.element(page.getByText(/Only models are added/)).toBeVisible();
		await input.fill('http://example.test/agent#agent-pair=test');
		await expect.element(page.getByText(/access to its files and shell/)).toBeVisible();
	} finally {
		agentServers.adding = false;
	}
});
