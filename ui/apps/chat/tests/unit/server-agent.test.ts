import { MessageRole, SessionMethod } from '#lib/enums/index.ts';
import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
import { ServerSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';

class Socket {
	static current: Socket;
	onclose?: () => void;
	onmessage?: (e: { data: string }) => void;
	onopen?: () => void;
	static OPEN = 1;
	readyState = 1;
	sent: { id: number; method: string; params: Record<string, unknown> }[] = [];
	close() {
		this.readyState = 3;
		this.onclose?.();
	}
	constructor() {
		Socket.current = this;
	}
	receive(data: unknown) {
		this.onmessage?.({ data: JSON.stringify(data) });
	}
	reply(result: unknown) {
		this.receive({ id: this.sent.at(-1)?.id, result });
	}
	send(data: string) {
		this.sent.push(JSON.parse(data));
	}
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it('resumes after the last stored record and replaces partial text with the snapshot', async () => {
	vi.useFakeTimers();
	vi.stubGlobal('window', { location: { href: 'https://example.org/' } });
	vi.stubGlobal('WebSocket', Socket);
	vi.stubGlobal('fetch', async () => ({ json: async () => ({ authenticated: true }), ok: true }));
	const store = new ServerSessions();
	const meta = {
		archived: false,
		head: '1',
		id: 'a',
		model: 'test',
		seq: 1,
		status: 'running',
		title: 'Chat',
		updated: 1
	};
	const record = {
		id: '1',
		message: { content: 'first', role: MessageRole.ASSISTANT },
		parent: '',
		seq: 1,
		synthetic: false,
		timestamp: 1
	};
	const connection = store.client.connect();

	await vi.advanceTimersByTimeAsync(0);
	const socket = Socket.current;

	socket.onopen?.();
	await Promise.resolve();
	socket.reply([meta]);
	await connection;
	const selection = store.select('a');

	socket.reply(meta);
	await selection;
	store.event({ data: { delta: 'before snapshot' }, type: 'text' });
	socket.receive({
		method: 'session.event',
		params: { data: record, session: 'a', type: 'message' }
	});
	const snapshot = { inbox: [], metadata: meta, partial: { text: 'pending' }, permission: null };

	store.event({ data: snapshot, type: 'snapshot' });
	expect(store.messages[0].model).toBe('test');
	const pending = store.client.request(SessionMethod.CANCEL, { session: 'a' });

	socket.close();
	await expect(pending).rejects.toThrow('closed');
	await vi.advanceTimersByTimeAsync(500);
	const next = Socket.current;

	next.onopen?.();
	await Promise.resolve();
	next.reply([meta]);
	await vi.advanceTimersByTimeAsync(0);
	expect(next.sent.at(-1)).toMatchObject({
		method: 'session.subscribe',
		params: { session: 'a', since: 1 }
	});
	next.reply(meta);
	next.receive({
		method: 'session.event',
		params: {
			data: { ...snapshot, partial: { text: 'continued' } },
			session: 'a',
			type: 'snapshot'
		}
	});
	next.receive({
		method: 'session.event',
		params: { data: { delta: 'other' }, session: 'b', type: 'text' }
	});
	expect(store.messages.map((m) => m.content)).toEqual(['first', 'continued']);
	next.receive({ method: 'session.deleted', params: { session: 'a' } });
	expect(store.active).toBeNull();
	expect(store.messages).toEqual([]);
	store.client.close();
});

it('drops the subscription on revocation and reopens the session on the same socket', async () => {
	vi.useFakeTimers();
	vi.stubGlobal('window', { location: { href: 'https://example.org/' } });
	vi.stubGlobal('WebSocket', Socket);
	vi.stubGlobal('fetch', async () => ({ json: async () => ({ authenticated: true }), ok: true }));
	const store = new ServerSessions();
	const meta = { id: 'a', model: 'test', status: 'idle', title: 'Shared', updated: 1 };
	const connection = store.client.connect();

	await vi.advanceTimersByTimeAsync(0);
	const socket = Socket.current;

	socket.onopen?.();
	await Promise.resolve();
	socket.reply([meta]);
	await connection;
	const selection = store.select('a');

	socket.reply(meta);
	await selection;
	socket.receive({ method: 'session.visibility' });
	socket.reply([]);
	await vi.advanceTimersByTimeAsync(0);
	expect(store.active).toBeNull();
	expect(socket.sent.at(-1)).toMatchObject({
		method: 'session.unsubscribe',
		params: { session: 'a' }
	});
	socket.reply(null);
	socket.receive({ method: 'session.visibility' });
	socket.reply([meta]);
	await vi.advanceTimersByTimeAsync(0);
	const reopen = store.select('a');

	expect(socket.sent.at(-1)).toMatchObject({
		method: 'session.subscribe',
		params: { session: 'a', since: 0 }
	});
	socket.reply(meta);
	expect(await reopen).toBe(true);
	store.client.close();
});

it('skips redeeming a pairing code when the browser is already paired', async () => {
	const calls: string[] = [];
	const loc = {
		hash: '#agent-pair=deadbeef&to=%23%2Fchat%2F1',
		href: 'http://localhost:9931/agent#agent-pair=deadbeef&to=%23%2Fchat%2F1',
		pathname: '/agent',
		search: ''
	};

	vi.stubGlobal('location', loc);
	vi.stubGlobal('window', { location: loc });
	vi.stubGlobal('history', { replaceState: vi.fn(), state: null });
	vi.stubGlobal('fetch', async (url: string) => {
		calls.push(String(url));

		return {
			json: async () => ({ authenticated: true, paired: true, startup: 'abc' }),
			ok: true
		};
	});

	agentPairing.capture();
	expect(agentPairing.hasCode).toBe(true);
	await agentPairing.exchange();
	expect(calls.some((u) => u.endsWith('/agent/status'))).toBe(true);
	expect(calls.some((u) => u.endsWith('/agent/auth'))).toBe(false);
});

it('batches streaming deltas in requestAnimationFrame, keeps tool and assistant partials separate, and cancels cleanly', async () => {
	vi.useFakeTimers();
	const frames = new Map<number, FrameRequestCallback>();

	let nextFrame = 1;

	const cancelSpy = vi.fn((id: number) => {
		frames.delete(id);
	});

	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
		const id = nextFrame++;

		frames.set(id, cb);

		return id;
	});
	vi.stubGlobal('cancelAnimationFrame', cancelSpy);
	vi.stubGlobal('window', {
		addEventListener: vi.fn(),
		location: { href: 'https://example.org/' },
		removeEventListener: vi.fn()
	});
	vi.stubGlobal('document', {
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		visibilityState: 'visible'
	});
	vi.stubGlobal('WebSocket', Socket);
	vi.stubGlobal('fetch', async () => ({ json: async () => ({ authenticated: true }), ok: true }));

	const store = new ServerSessions();
	const meta = {
		archived: false,
		head: '',
		id: 's1',
		model: 'test',
		seq: 0,
		status: 'running',
		title: 'Chat',
		updated: 1
	};
	const connectPromise = store.client.connect();

	await vi.advanceTimersByTimeAsync(0);
	const socket = Socket.current;

	socket.onopen?.();
	await Promise.resolve();
	socket.reply([meta]);
	await connectPromise;

	const selectPromise = store.select('s1');

	socket.reply(meta);
	await selectPromise;
	store.event({
		data: {
			inbox: [],
			metadata: meta,
			partial: {
				text: 'Thinking...',
				tool: {
					content: 'tool out',
					tool_call: { function: { arguments: '{}', name: 'bash' }, id: 't1', type: 'function' }
				}
			},
			permission: null
		},
		type: 'snapshot'
	});

	// Both assistant and tool partial rows exist without clobbering each other.
	expect(store.messages.map((m) => [m.role, m.content])).toEqual([
		[MessageRole.ASSISTANT, 'Thinking...'],
		[MessageRole.TOOL, 'tool out']
	]);

	// Multiple deltas queue only one rAF callback.
	store.event({ data: { delta: ' more' }, type: 'text' });
	store.event({ data: { delta: ' text' }, type: 'text' });
	expect(frames.size).toBe(1);
	expect(store.messages[0].content).toBe('Thinking...');

	// Flushing the frame applies both deltas at once.
	const [[id, cb]] = [...frames.entries()];

	frames.delete(id);
	cb(16);
	expect(store.messages[0].content).toBe('Thinking... more text');

	// Pending frame is cancelled on clear() so no leaked rAF runs later.
	store.event({ data: { delta: ' pending' }, type: 'text' });
	expect(frames.size).toBe(1);
	store.clear();
	expect(cancelSpy).toHaveBeenCalled();
	expect(frames.size).toBe(0);

	// Closing the client removes wake listeners cleanly.
	store.client.close();
	expect(document.removeEventListener).toHaveBeenCalledWith(
		'visibilitychange',
		expect.any(Function)
	);
	expect(window.removeEventListener).toHaveBeenCalledWith('online', expect.any(Function));
});

it('shows optimistic user messages immediately and reconciles without duplicates', async () => {
	vi.useFakeTimers();
	vi.stubGlobal('window', { location: { href: 'https://example.org/' } });
	vi.stubGlobal('WebSocket', Socket);
	vi.stubGlobal('fetch', async () => ({ json: async () => ({ authenticated: true }), ok: true }));

	const store = new ServerSessions();
	const meta = {
		archived: false,
		head: '',
		id: 's2',
		model: 'test',
		seq: 0,
		status: 'idle',
		title: 'Chat',
		updated: 1
	};
	const connectPromise = store.client.connect();

	await vi.advanceTimersByTimeAsync(0);
	const socket = Socket.current;

	socket.onopen?.();
	await Promise.resolve();
	socket.reply([meta]);
	await connectPromise;

	const selectPromise = store.select('s2');

	socket.reply(meta);
	await selectPromise;
	store.event({
		data: { inbox: [], metadata: meta, partial: {}, permission: null },
		type: 'snapshot'
	});

	// the pending reply shows with the sent message, before the server answers
	store.showOptimisticUserMessage('s2', 'hello phone');
	expect(store.messages.map((m) => [m.role, m.content])).toEqual([
		[MessageRole.USER, 'hello phone'],
		[MessageRole.ASSISTANT, '']
	]);

	// Server echoes the real user message -> replaces optimistic row cleanly with no duplicate.
	store.event({
		data: {
			id: 'real-1',
			message: { content: 'hello phone', role: MessageRole.USER },
			parent: '',
			seq: 1,
			synthetic: false,
			timestamp: 2
		},
		type: 'message'
	});
	expect(store.messages.map((m) => m.role)).toEqual([MessageRole.USER, MessageRole.ASSISTANT]);
	expect(store.messages[0].id).toBe('real-1');

	// a turn that ends without a reply leaves no pending row
	store.event({ data: { reason: 'aborted' }, type: 'done' });
	expect(store.messages.map((m) => m.id)).toEqual(['real-1']);
	store.client.close();
});

it('detects remote client state and disconnects only the current paired device', async () => {
	const storage = new Map<string, string>();

	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		removeItem: (key: string) => storage.delete(key),
		setItem: (key: string, value: string) => storage.set(key, value)
	});
	vi.stubGlobal('location', { host: '100.64.1.2:9931', hostname: '100.64.1.2' });
	vi.stubGlobal('window', {
		location: { href: 'http://100.64.1.2:9931/agent', origin: 'http://100.64.1.2:9931' }
	});

	// With an added remote server active, client reflects that host's name and address.
	agentServers.list = [{ base: 'http://100.64.1.2:9931', name: 'Studio Mac', token: 'dev1.sec' }];
	agentServers.activate('http://100.64.1.2:9931');
	expect(agentServers.isRemoteClient).toBe(true);
	expect(agentServers.activeHostName).toBe('Studio Mac');
	expect(agentServers.activeHostAddress).toBe('100.64.1.2:9931');

	// Switching back clears active remote server.
	agentServers.activate(null);
	agentServers.list = [];
	expect(agentServers.active).toBeUndefined();

	// disconnectCurrentDevice loads devices and revokes only the `current: true` device.
	const calls: { method: string; url: string }[] = [];

	vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
		const url = String(input);
		const method = init?.method ?? 'GET';

		calls.push({ method, url });

		if (method === 'GET') {
			return {
				json: async () => [
					{
						created_at: 1,
						current: false,
						id: 'host-app',
						last_seen: 2,
						user_agent: 'LlamaAgent/1.0'
					},
					{
						created_at: 3,
						current: true,
						id: 'phone-1',
						last_seen: 4,
						user_agent: 'iPhone Safari/'
					}
				],
				ok: true,
				status: 200
			};
		}

		return { json: async () => ({ revoked: true }), ok: true, status: 200 };
	});

	remoteControl.devices = [];
	expect(await remoteControl.disconnectCurrentDevice()).toBe(true);
	expect(calls).toEqual([
		{ method: 'GET', url: '/agent/devices' },
		{ method: 'DELETE', url: '/agent/devices/phone-1' }
	]);
	expect(remoteControl.devices).toEqual([]);
});
