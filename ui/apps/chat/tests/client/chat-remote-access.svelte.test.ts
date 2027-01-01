import '../../src/app.css';
import Environment from '#lib/components/app/chat/ChatScreen/ChatScreenEnvironment.svelte';
import Card from '#lib/components/app/chat/ChatScreen/ChatScreenSidePanelCard.svelte';
import SettingsRemoteControlTab from '#lib/components/app/settings/SettingsChat/SettingsRemoteControlTab.svelte';
import { ChatSidePanel, RemoteReach } from '#lib/enums/index.ts';
import { GitService } from '#lib/services/git.service.ts';
import { ServerAgent } from '#lib/services/server-agent.ts';
import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import {
	chatSidePanelStore,
	conversationsStore,
	deviceStore,
	toolsStore
} from '#lib/stores/index.ts';
import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { tick } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

afterEach(() => vi.restoreAllMocks());

it('keeps collapsed cards as tall as Context', async () => {
	vi.spyOn(chatSidePanelStore, 'isCollapsed').mockReturnValue(true);
	const heights = Object.values(ChatSidePanel).map((panel) => {
		const { container } = render(Card, {
			onReorderKeydown: vi.fn(),
			onReorderPointerDown: vi.fn(),
			panel,
			reorderable: true
		});

		container.className = 'group/card sidebar-surface shrink-0 p-4 text-body-sm';

		return container;
	});

	await document.fonts.ready;
	const sizes = heights.map((el) => el.getBoundingClientRect().height);

	expect(sizes[0]).toBeGreaterThan(32);
	expect(sizes).toEqual(sizes.map(() => sizes[1]));
});

it('links to the home workspace while the selected chat runs on another machine', async () => {
	const base = 'https://studio.example';
	const home = 'https://laptop.example/agent';
	const host = $state({ base });
	const git = $state({ repository: '/repo/' });

	vi.spyOn(agentServers, 'environments', 'get').mockImplementation(() => [
		{ base: host.base, name: 'Studio', token: 'mock' }
	]);
	vi.spyOn(agentServers, 'active', 'get').mockImplementation(() => agentServers.environments[0]);
	vi.spyOn(conversationsStore, 'activeConversation', 'get').mockReturnValue({
		currNode: null,
		cwd: '/repo',
		id: 'session',
		lastModified: 1,
		name: 'Chat',
		worktree: '/worktrees/feature'
	});
	vi.spyOn(deviceStore, 'isMobile', 'get').mockReturnValue(false);
	vi.spyOn(remoteControl, 'hasAppBridge', 'get').mockReturnValue(true);
	vi.spyOn(remoteControl, 'sessionAccess').mockResolvedValue(true);
	vi.spyOn(remoteControl, 'isExposed', 'get').mockReturnValue(true);
	const reach = vi.spyOn(remoteControl, 'loadReach').mockResolvedValue(undefined);

	vi.spyOn(remoteControl, 'loadDevices').mockResolvedValue(true);
	const issue = vi
		.spyOn(agentPairing, 'issue')
		.mockResolvedValue({ code: 'example', urls: [home] });

	vi.spyOn(toolsStore, 'hasServerTool').mockReturnValue(true);
	const commit = '0123456789abcdef0123456789abcdef01234567';
	const readCommit = vi.spyOn(GitService, 'branchCommit').mockResolvedValue(commit);

	vi.spyOn(GitService, 'head').mockResolvedValue({
		isDetached: false,
		isWorktree: true,
		label: 'feature',
		get repository() {
			return git.repository;
		}
	});
	const previous = serverSessions.connected;
	const previousReach = remoteControl.reach;

	remoteControl.reach = { lan: [], reach: RemoteReach.NETWORK, tailscale: null };
	serverSessions.connected = true;
	try {
		const screen = render(Environment);
		const directory = screen.getByRole('button', { name: /^repo$/ });
		const branch = screen.getByRole('button', { name: /feature.*Worktree/ });
		const change = screen.getByRole('button', { name: 'Change working directory' });

		await expect.element(directory).toBeVisible();
		await expect.element(branch).toBeVisible();
		await expect.element(change).not.toBeInTheDocument();
		const arrows = screen.container.querySelectorAll('.lucide-chevron-down');

		expect(arrows.length).toBeGreaterThanOrEqual(2);
		const rightEdges = Array.from(arrows, (el) => el.getBoundingClientRect().right);

		expect(Math.max(...rightEdges) - Math.min(...rightEdges)).toBeLessThan(1);
		const toggle = screen.getByRole('switch', { name: 'Remote Access' });

		expect(toggle.element().getBoundingClientRect().right).toBeLessThan(rightEdges[0]);
		await directory.click();
		await expect
			.element(screen.getByText('/worktrees/feature', { exact: true }))
			.not.toBeInTheDocument();
		await expect.element(change).toBeEnabled();
		await expect.element(change).toHaveTextContent('/repo');
		expect(readCommit).not.toHaveBeenCalled();
		await branch.click();
		await expect.element(screen.getByText(commit)).toBeVisible();
		await expect.element(screen.getByText('/worktrees/feature', { exact: true })).toBeVisible();
		expect(readCommit).toHaveBeenCalledWith('/repo/', 'feature', expect.any(AbortSignal));
		expect(change.element().getBoundingClientRect().top).toBeLessThan(
			screen.getByText('/worktrees/feature', { exact: true }).element().getBoundingClientRect().top
		);
		const repository = screen.getByText('Repository', { exact: true });

		await expect.element(repository).not.toBeInTheDocument();
		git.repository = '/parent';
		await expect.element(repository).toBeVisible();
		await expect.element(screen.getByText('/parent', { exact: true })).toBeVisible();
		await expect.element(screen.getByRole('switch', { name: 'Remote Access' })).toBeVisible();
		expect(issue).not.toHaveBeenCalled();
		await screen.getByRole('button', { name: 'Remote Access' }).click();
		await expect.element(screen.getByAltText('Agent pairing QR code')).toBeVisible();
		expect(issue).toHaveBeenCalledTimes(1);
		await expect
			.element(screen.getByRole('button', { name: 'Pair a device' }))
			.not.toBeInTheDocument();
		await page.getByText('Computer', { exact: true }).click();
		await expect
			.poll(() => screen.container.querySelector('code')?.textContent)
			.toContain(home + '#agent-pair=example&to=');
		const link = decodeURIComponent(screen.container.querySelector('code')!.textContent!);

		expect(link).toContain('session&workspace=' + base);
		expect(link).not.toContain('mock');
		expect(reach).toHaveBeenCalled();
		vi.mocked(GitService.head).mockResolvedValueOnce(null);
		host.base = 'https://other.example';
		await tick();
		expect(screen.container.querySelector('code')).toBeNull();
		await expect.element(branch).not.toBeInTheDocument();
		await expect.element(screen.getByText(commit)).not.toBeInTheDocument();
	} finally {
		remoteControl.reach = previousReach;
		serverSessions.connected = previous;
	}
});

it('waits for network access in Settings and shows the QR code when enabled', async () => {
	const previous = remoteControl.reach;

	vi.spyOn(remoteControl, 'hasAppBridge', 'get').mockReturnValue(true);
	vi.spyOn(remoteControl, 'loadReach').mockResolvedValue(undefined);
	vi.spyOn(remoteControl, 'loadDevices').mockResolvedValue(true);
	const issue = vi.spyOn(agentPairing, 'issue').mockResolvedValue({
		code: 'example',
		urls: ['https://laptop.example/agent']
	});

	try {
		remoteControl.reach = { lan: [], reach: RemoteReach.LOCAL, tailscale: null };
		const screen = render(SettingsRemoteControlTab);

		await tick();
		expect(issue).not.toHaveBeenCalled();
		await expect.element(screen.getByRole('switch')).not.toBeInTheDocument();
		await expect.element(screen.getByText('Only this computer can open the agent.')).toBeVisible();
		const headings = screen.container.querySelectorAll('h3');

		expect(headings).toHaveLength(2);
		for (const heading of headings) {
			expect(getComputedStyle(heading).paddingLeft).toBe('0px');
		}
		remoteControl.reach = {
			canChange: false,
			lan: [],
			reach: RemoteReach.TAILSCALE,
			tailscale: '100.64.0.7'
		};
		await expect.element(screen.getByText('100.64.0.7')).toBeVisible();
		await expect.element(screen.getByRole('switch')).not.toBeInTheDocument();
		await expect.element(screen.getByAltText('Agent pairing QR code')).toBeVisible();
		expect(issue).toHaveBeenCalledTimes(1);
	} finally {
		remoteControl.reach = previous;
	}
});

it('shows a detached commit and removes the Git row outside a repository', async () => {
	const commit = '0123456789abcdef0123456789abcdef01234567';
	const session = $state({
		currNode: null,
		cwd: '/checkout',
		id: 'test',
		lastModified: 1,
		name: 'Chat'
	});

	vi.spyOn(conversationsStore, 'activeConversation', 'get').mockReturnValue(session);
	vi.spyOn(remoteControl, 'sessionAccess').mockResolvedValue(true);
	vi.spyOn(toolsStore, 'hasServerTool').mockReturnValue(true);
	vi.spyOn(GitService, 'head')
		.mockResolvedValueOnce({
			commit,
			isDetached: true,
			label: '0123456',
			repository: session.cwd
		})
		.mockResolvedValue(null);
	const readCommit = vi.spyOn(GitService, 'branchCommit');
	const previous = serverSessions.connected;

	serverSessions.connected = true;
	try {
		const screen = render(Environment);
		const branch = screen.getByRole('button', { name: '0123456' });

		await branch.click();
		await expect.element(screen.getByText('Detached HEAD')).toBeVisible();
		await expect.element(screen.getByText(commit)).toBeVisible();
		await expect
			.element(screen.getByRole('button', { name: 'Change working directory' }))
			.not.toBeInTheDocument();
		expect(readCommit).not.toHaveBeenCalled();
		session.cwd = '/documents';
		await expect.element(branch).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'documents' })).toBeVisible();
	} finally {
		serverSessions.connected = previous;
	}
});

it('changes only the current session from a browser without the app bridge', async () => {
	vi.spyOn(remoteControl, 'hasAppBridge', 'get').mockReturnValue(false);
	vi.spyOn(deviceStore, 'isMobile', 'get').mockReturnValue(false);
	const state = $state({ id: 'first' });
	const base = 'https://studio.example';

	vi.spyOn(conversationsStore, 'activeConversation', 'get').mockImplementation(() => ({
		currNode: null,
		environment: base,
		id: state.id,
		lastModified: 1,
		name: 'Test'
	}));
	const access = vi
		.spyOn(remoteControl, 'sessionAccess')
		.mockImplementation(async (_base, _id, enabled) => enabled ?? true);
	const reach = vi.spyOn(remoteControl, 'setReach');
	const issue = vi.spyOn(agentPairing, 'issue').mockRejectedValue(new Error('Unexpected pairing'));
	const screen = render(Environment);
	const toggle = screen.getByRole('switch', { name: 'Remote Access' });

	await expect.element(toggle).toBeEnabled();
	await expect.element(toggle).toHaveAttribute('aria-checked', 'true');
	await toggle.click();
	await expect.element(toggle).toHaveAttribute('aria-checked', 'false');
	expect(access).toHaveBeenLastCalledWith(base, 'first', false);
	await screen.getByRole('button', { name: 'Remote Access' }).click();
	await tick();
	expect(issue).not.toHaveBeenCalled();
	let finishRead!: (value: boolean) => void;

	access.mockReturnValueOnce(new Promise<boolean>((resolve) => (finishRead = resolve)));
	state.id = 'second';
	await tick();
	await expect.element(toggle).toHaveAttribute('aria-checked', 'true');
	await expect.element(toggle).toBeEnabled();
	expect(access).toHaveBeenLastCalledWith(base, 'second');
	finishRead(false);
	await expect.element(toggle).toHaveAttribute('aria-checked', 'false');

	access.mockReturnValueOnce(new Promise<boolean>((resolve) => (finishRead = resolve)));
	state.id = 'third';
	await tick();
	await toggle.click();
	expect(access).toHaveBeenLastCalledWith(base, 'third', false);
	finishRead(true);
	await tick();
	await expect.element(toggle).toHaveAttribute('aria-checked', 'false');
	expect(reach).not.toHaveBeenCalled();
});

it('uses the workspace socket for both session lists and selected external sessions', async () => {
	const base = 'https://studio.example';
	const prior = agentServers.shared;
	const active = agentServers.activeBase;
	const listener = {
		disconnected: vi.fn(),
		event: vi.fn(),
		inference: vi.fn(),
		list: vi.fn(),
		remove: vi.fn(),
		update: vi.fn()
	};
	const urls: URL[] = [];

	class Socket {
		onmessage?: (event: { data: string }) => void;
		onopen?: () => void;
		static OPEN = 1;
		readyState = 1;
		close() {}
		constructor(url: URL) {
			urls.push(url);
			queueMicrotask(() => this.onopen?.());
		}
		send(input: string) {
			const { id } = JSON.parse(input);

			queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, result: [] }) }));
		}
	}
	vi.stubGlobal('WebSocket', Socket);
	vi.spyOn(agentPairing, 'check').mockResolvedValue(true);
	agentServers.shared = [{ base, name: 'Studio' }];
	agentServers.activeBase = base;
	const selected = new ServerAgent(listener);
	const watcher = new ServerAgent(listener, { base });

	try {
		await selected.connect();
		await watcher.connect();
		expect(urls).toHaveLength(2);
		for (const url of urls) {
			expect(url.host).toBe(location.host);
			expect(url.pathname).toMatch(/\/agent\/ws$/);
			expect(url.searchParams.get('environment')).toBe(base);
			expect(url.searchParams.has('token')).toBe(false);
		}
	} finally {
		selected.close();
		watcher.close();
		vi.unstubAllGlobals();
		agentServers.activeBase = active;
		agentServers.shared = prior;
	}
});
