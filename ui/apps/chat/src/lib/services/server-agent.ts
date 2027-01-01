import type { ToolCall } from '@ggml-org/llama-harness';
import { AGENT_ERROR_METHOD, AGENT_SOCKET_PATH, AGENT_TOKEN_PARAM } from '#lib/constants/index.ts';
import { type ReasoningEffort, SessionMethod, SessionNotification } from '#lib/enums/index.ts';
import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import type { DatabaseMessage } from '#lib/types/database.js';
import type {
	BackgroundTask,
	ChatMessagePromptProgress,
	ChatMessageTimings
} from '#lib/types/index.ts';
import { serverUrl } from '#lib/utils/server-config.ts';

const SESSION_METHOD_PREFIX = 'session.';

export interface SessionMetadata {
	auto_compact?: boolean;
	/** Absolute path of the folder the session's tools work in; empty for the server's own */
	cwd?: string;
	/** Name of the group the session is filed in; empty for none */
	group?: string;
	/** The session's own git worktree, where its tools work in place of `cwd` */
	worktree?: string;
	/** When the session asks before a tool that writes or runs commands: a ToolPermissionMode */
	permission_mode?: string;
	reasoning?: { effort: ReasoningEffort; budget?: number };
	/** Where a drag left the session among the sidebar's rows; sorts it in place of `updated` */
	order?: number;
	pinned?: boolean;
	/** What the session is about and where it stands, as its agent last wrote it */
	summary?: string;
	/** Owning parent session ID for nested sub-sessions and hidden subagents; empty for top-level sessions */
	parent_id?: string;
	/** Semantic kind of this session: top-level session, visible nested sub-session, or hidden subagent */
	kind?: 'session' | 'subsession' | 'subagent';
	/** Hidden from default sidebar/list views (used for subagent sub-sessions until promoted) */
	hidden?: boolean;
	/** Parent tool_call_id that spawned or last ran this subagent sub-session */
	handoff?: boolean;
	needs_input?: boolean;
	parent_message_id?: string;
	parent_tool_call_id?: string;
	id: string;
	head: string;
	title: string;
	updated: number;
	archived: boolean;
	model: string;
	seq: number;
	status: string;
}

export interface SessionRecord {
	id: string;
	parent: string;
	seq: number;
	timestamp: number;
	synthetic: boolean;
	/** Assistant records: the timings of the request that wrote the message. */
	timings?: ChatMessageTimings;
	/** Subagent tool result records: the child conversation's full messages, for UI display only. */
	subagent?: SessionRecord['message'][];
	/** Subagent tool result records: ID of the backing hidden sub-session. */
	subagent_session_id?: string;
	message: {
		compaction_kept?: number;
		role: DatabaseMessage['role'];
		content?: string | { text?: string; image_url?: { url: string } }[];
		tool_calls?: ToolCall[];
		tool_call_id?: string;
		reasoning_content?: string;
	};
}

export interface SubagentPartial {
	text?: string;
	reasoning?: string;
	tool?: { tool_call: ToolCall; content?: string };
}

export interface SubagentSnapshot {
	tool_call_id: string;
	session_id?: string;
	messages: SessionRecord['message'][];
	partial: SubagentPartial;
}

export type SubagentStreamEvent =
	| { tool_call_id: string; session_id?: string; event: 'start'; message: SessionRecord['message'] }
	| { tool_call_id: string; session_id?: string; event: 'text' | 'reasoning'; delta: string }
	| { tool_call_id: string; session_id?: string; event: 'tool_call'; tool_call: ToolCall }
	| {
			tool_call_id: string;
			session_id?: string;
			event: 'tool_update';
			tool_call: ToolCall;
			content?: string;
	  }
	| {
			tool_call_id: string;
			session_id?: string;
			event: 'message';
			message: SessionRecord['message'];
	  };

export interface SessionQuestion {
	id: string;
	questions: {
		question: string;
		options?: { label: string; description?: string; recommended?: boolean }[];
	}[];
}

export interface SessionPermission {
	id: string;
	subagent_call_id?: string;
	tool_call: ToolCall;
}

export interface SessionInboxItem {
	synthetic?: boolean;
	id: number;
	delivery: string;
	message: SessionRecord['message'];
}

export type SessionEvent =
	| { type: 'message'; data: SessionRecord & { inbox_id?: number } }
	| {
			type: 'snapshot';
			data: {
				metadata: SessionMetadata;
				partial: {
					text?: string;
					reasoning?: string;
					tool_calls?: ToolCall[];
					tool?: { tool_call: ToolCall; content?: string };
					progress?: ChatMessagePromptProgress;
					timings?: ChatMessageTimings;
					subagent?: SubagentSnapshot;
					subagents?: SubagentSnapshot[];
				};
				question?: SessionQuestion | null;
				permission: SessionPermission | null;
				inbox: SessionInboxItem[];
				/** The session's background tasks; missing on a server that does not list them. */
				tasks?: BackgroundTask[];
			};
	  }
	/** The session's background tasks, each time one starts, prints or ends. */
	| { type: 'tasks'; data: BackgroundTask[] }
	| { type: 'question'; data: SessionQuestion }
	| { type: 'question_answered'; data: { id: string } }
	| { type: 'permission'; data: SessionPermission }
	| { type: 'permission_answered'; data: { id: string } }
	| { type: 'inbox_added' | 'inbox_updated'; data: SessionInboxItem }
	| { type: 'inbox_cancelled'; data: { id: number } }
	| { type: 'subagent'; data: SubagentStreamEvent }
	| { type: 'text' | 'reasoning'; data: { delta: string } }
	| {
			type: 'timings';
			data: {
				progress?: ChatMessagePromptProgress;
				timings?: ChatMessageTimings;
			};
	  }
	| { type: 'tool_call_delta'; data: { tool_calls: ToolCall[] } }
	| { type: 'tool_call' | 'tool_update'; data: { tool_call: ToolCall; content?: string } }
	| { type: 'error' | 'input_error'; data: { message: string } }
	| { type: 'done'; data: { reason: string } };

export interface SessionListener {
	list(sessions: SessionMetadata[]): void;
	update(meta: SessionMetadata): void;
	remove(id: string): void;
	event(event: SessionEvent): void;
	disconnected(): void;
	/** The server's agent cannot start: its reason, sent before it closes the socket. */
	failed?(message: string): void;
}

/** A server whose agent a client talks to: its address, empty for the app's own, and its token. */
export interface SessionServer {
	base: string;
	token?: string;
}

export class ServerAgent {
	private active = '';

	private delay = 500;

	private generation = 0;
	private nextId = 0;
	private observers = new Set<(method: string) => void>();
	private readonly onWake = () => {
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

		if (
			this.ws &&
			(this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
		) {
			return;
		}

		clearTimeout(this.retry);
		this.retry = undefined;
		this.delay = 500;
		void this.connect().catch(() => {});
	};
	private pending = new Map<
		number,
		{ resolve: (value: unknown) => void; reject: (error: Error) => void }
	>();
	private retry?: ReturnType<typeof setTimeout>;
	private seq = 0;
	private wakeAttached = false;
	private ws?: WebSocket;
	/** Sends a method by its full name; `request` is for the `session.` ones. */
	async call<T = void>(method: string, params: Record<string, unknown> = {}): Promise<T> {
		const ws = this.ws;

		if (!ws || ws.readyState !== WebSocket.OPEN)
			throw new Error('Agent disconnected. Reconnecting...');

		const id = ++this.nextId;

		ws.send(JSON.stringify({ id, method, params }));

		return new Promise<T>((resolve, reject) =>
			this.pending.set(id, { reject, resolve: (value) => resolve(value as T) })
		);
	}

	close() {
		this.generation++;
		clearTimeout(this.retry);
		this.retry = undefined;
		this.detachWakeListeners();
		const ws = this.ws;

		this.ws = undefined;
		ws?.close();
		for (const request of this.pending.values())
			request.reject(new Error('Agent connection closed'));
		this.pending.clear();
	}

	async connect() {
		this.close();
		this.attachWakeListeners();
		const generation = this.generation;
		const target = this.server ?? agentServers.active;

		try {
			// only the chats' own server asks the user to pair: another one just stays unreachable
			if (!this.server && (!(await agentPairing.check()) || generation !== this.generation)) return;
		} catch {
			if (generation === this.generation) {
				this.listener.disconnected();
				this.reconnect();
			}

			return;
		}
		const base = target?.base;
		// A shared session has no credential on this device. Never retry it directly or on the local agent.
		const relay = base && !target.token;
		const path = base && !relay ? base + AGENT_SOCKET_PATH : serverUrl(AGENT_SOCKET_PATH);
		const url = new URL(path, window.location.href);

		url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';

		if (relay) url.searchParams.set('environment', base);
		else if (target?.token) url.searchParams.set(AGENT_TOKEN_PARAM, target.token);

		const ws = new WebSocket(url);

		this.ws = ws;
		await new Promise<void>((resolve, reject) => {
			const timeout = setTimeout(() => ws.close(), 10000);

			ws.onopen = () => {
				clearTimeout(timeout);
				resolve();
			};
			ws.onmessage = ({ data }) => {
				if (this.ws !== ws) return;

				const msg = JSON.parse(data);
				const request = this.pending.get(msg.id);

				if (!request && typeof msg.method === 'string') {
					for (const notify of this.observers) notify(msg.method);
				}

				if (request) {
					this.pending.delete(msg.id);

					if (msg.error) request.reject(new Error(msg.error.message));
					else request.resolve(msg.result);
				} else if (msg.method === AGENT_ERROR_METHOD) this.listener.failed?.(msg.params.message);
				else if (msg.method === SessionNotification.VISIBILITY) {
					void this.request<SessionMetadata[]>(SessionMethod.LIST)
						.then((sessions) => {
							if (this.ws !== ws) return;

							this.listener.list(sessions);

							if (this.active && !sessions.some((s) => s.id === this.active)) {
								const id = this.active;

								void this.select('');
								this.listener.remove(id);
							}
						})
						.catch(() => ws.close());
				} else if (msg.method === SessionNotification.UPDATED) this.listener.update(msg.params);
				else if (msg.method === SessionNotification.DELETED) {
					if (this.active === msg.params.session) this.active = '';

					this.listener.remove(msg.params.session);
				} else if (msg.method === SessionNotification.EVENT && msg.params.session === this.active) {
					const event: SessionEvent = msg.params;

					if (event.type === 'message') {
						if (event.data.seq <= this.seq) return;

						this.seq = event.data.seq;
					}

					this.listener.event(event);
				}
			};
			ws.onclose = () => {
				clearTimeout(timeout);
				const error = new Error('Agent connection closed');

				reject(error);

				if (this.ws !== ws) return;

				this.close();
				this.listener.disconnected();
				this.reconnect();
			};
		});

		if (this.ws !== ws) return;

		const sessions = await this.request<SessionMetadata[]>(SessionMethod.LIST);

		if (this.ws !== ws) return;

		this.delay = 500;
		this.listener.list(sessions);

		if (this.active) {
			if (sessions.some((s) => s.id === this.active))
				await this.request(SessionMethod.SUBSCRIBE, { session: this.active, since: this.seq });
			else {
				const id = this.active;

				this.active = '';
				this.listener.remove(id);
			}
		}
	}

	/** `server` names the one to talk to; without it the client follows the chats' own. */
	constructor(
		private listener: SessionListener,
		private server?: SessionServer
	) {}

	observe(callback: (method: string) => void) {
		this.observers.add(callback);

		return () => {
			this.observers.delete(callback);
		};
	}

	request<T = void>(method: SessionMethod, params: Record<string, unknown> = {}): Promise<T> {
		return this.call<T>(`${SESSION_METHOD_PREFIX}${method}`, params);
	}

	async select(session: string) {
		const previous = this.active;

		this.active = session;
		this.seq = 0;

		if (previous && this.ws?.readyState === WebSocket.OPEN)
			void this.request(SessionMethod.UNSUBSCRIBE, { session: previous }).catch(() => {});

		if (session) await this.request(SessionMethod.SUBSCRIBE, { session, since: 0 });
	}

	private attachWakeListeners() {
		if (this.wakeAttached) return;

		this.wakeAttached = true;

		if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
			document.addEventListener('visibilitychange', this.onWake);
		}

		if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
			window.addEventListener('online', this.onWake);
		}
	}

	private detachWakeListeners() {
		if (!this.wakeAttached) return;

		this.wakeAttached = false;

		if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
			document.removeEventListener('visibilitychange', this.onWake);
		}

		if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
			window.removeEventListener('online', this.onWake);
		}
	}

	private reconnect() {
		this.attachWakeListeners();
		clearTimeout(this.retry);
		this.retry = setTimeout(() => void this.connect().catch(() => {}), this.delay);
		this.delay = Math.min(this.delay * 2, 10000);
	}
}
