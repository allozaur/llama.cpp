import { agentInference } from './agent-inference.svelte.ts';
import { agentServers } from './agent-servers.svelte.ts';
import { chatActivityStore } from './chat/activity.svelte.ts';
import { chatProcessingStore } from './chat/processing.svelte.ts';
import { modelsStore } from './models/index.svelte.ts';
import {
	ENVIRONMENT_SWITCH_NOTICE_DELAY_MS,
	LOCAL_ENVIRONMENT,
	SERVER_SESSION_TOOLS_LOCALSTORAGE_KEY
} from '#lib/constants/index.ts';
import { REASONING_EFFORT_TOKENS } from '#lib/constants/reasoning-effort.constants.ts';
import {
	AttachmentLabel,
	AttachmentType,
	MessageRole,
	MessageType,
	ReasoningEffort,
	SessionMethod,
	SessionStatus,
	type ToolPermissionMode,
	type ToolSource,
	VisualPlacement
} from '#lib/enums/index.ts';
import { ChatService } from '#lib/services/chat.service.ts';
import {
	ServerAgent,
	type SessionEvent,
	type SessionInboxItem,
	type SessionMetadata,
	type SessionPermission,
	type SessionQuestion,
	type SessionRecord,
	type SubagentPartial,
	type SubagentStreamEvent
} from '#lib/services/server-agent.ts';
import { SessionTranscriptsService } from '#lib/services/session-transcripts.service.ts';
import { chatCanvasStore } from '#lib/stores/chat-canvas.svelte.ts';
import { chatSidePanelStore } from '#lib/stores/chat-side-panel.svelte.ts';
import type { BackgroundTask, ExportedConversation, ServerToolInfo } from '#lib/types/index.ts';
import { filterByLeafNodeId } from '#lib/utils/branching.ts';
import { parseLiveVisual } from '#lib/utils/render-html.ts';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { toast } from 'svelte-sonner';

export interface SessionToolPolicy {
	disabledTools?: string[];
	disabledToolCategories?: ToolSource[];
}

type SessionContent = SessionRecord['message']['content'];

function loadToolPolicies(): Record<string, SessionToolPolicy> {
	try {
		return JSON.parse(localStorage.getItem(SERVER_SESSION_TOOLS_LOCALSTORAGE_KEY) ?? '{}');
	} catch {
		return {};
	}
}

// storage may be off or full: a lost policy must not stop a session's removal or update
function saveToolPolicies(policies: Record<string, SessionToolPolicy>) {
	try {
		localStorage.setItem(SERVER_SESSION_TOOLS_LOCALSTORAGE_KEY, JSON.stringify(policies));
	} catch {
		// the policies stay in memory for this tab
	}
}

/** A session as the sidebar lists it, with the environment it lives in. */
export function sessionConversation(
	meta: SessionMetadata,
	environment: string,
	policy?: SessionToolPolicy
): DatabaseConversation {
	return {
		...policy,
		archived: meta.archived,
		autoCompact: meta.auto_compact ?? true,
		currNode: meta.head || null,
		cwd: meta.cwd || undefined,
		environment,
		groupId: meta.group || undefined,
		handoff: meta.handoff,
		hidden: meta.hidden || undefined,
		id: meta.id,
		lastModified: meta.updated,
		name: meta.title,
		needsInput: meta.needs_input,
		order: meta.order,
		parentMessageId: meta.parent_message_id,
		parentSessionId: meta.parent_id || undefined,
		permissionMode: meta.permission_mode as ToolPermissionMode | undefined,
		pinned: meta.pinned,
		reasoningEffort: meta.reasoning?.effort,
		server: true,
		sessionKind: meta.kind,
		summary: meta.summary || undefined,
		worktree: meta.worktree || undefined
	};
}

/** A text file as a message carries it: a part of its own, with the header of `formatAttachmentText`. */
const FILE_PART = new RegExp(`^\\n\\n--- ${AttachmentLabel.FILE}: (.+?) ---\\n([\\s\\S]*)$`);

function message(session: string, record: SessionRecord, model: string): DatabaseMessage {
	const { message: item } = record;
	const content = item.content ?? '';
	const parts = Array.isArray(content) ? content : [];
	const files = parts.map((part) => part.text?.match(FILE_PART) ?? null);

	return {
		children: [],
		content:
			typeof content === 'string'
				? content
				: parts
						.filter((_, i) => !files[i])
						.map((p) => p.text ?? '')
						.join(''),
		convId: session,
		// the files show as chips again, as in the message that was sent
		extra: parts.flatMap((part, i): DatabaseMessageExtra[] => {
			const file = files[i];

			if (file) return [{ content: file[2], name: file[1], type: AttachmentType.TEXT }];

			return part.image_url
				? [{ base64Url: part.image_url.url, name: `image-${i}`, type: AttachmentType.IMAGE }]
				: [];
		}),
		id: record.id,
		isSynthetic: record.synthetic,
		kept: item.compaction_kept,
		model: item.role === MessageRole.ASSISTANT ? model : undefined,
		parent: record.parent || null,
		reasoningContent: item.reasoning_content,
		role: item.role,
		timestamp: record.timestamp,
		timings: record.timings,
		toolCallId: item.tool_call_id,
		toolCalls: item.tool_calls ? JSON.stringify(item.tool_calls) : undefined,
		type:
			item.compaction_kept !== undefined
				? MessageType.COMPACTION
				: item.role === MessageRole.SYSTEM
					? MessageType.SYSTEM
					: MessageType.TEXT
	};
}

export interface SubagentTranscript {
	messages: DatabaseMessage[];
	running: boolean;
	sessionId?: string;
}

interface SubagentLiveState {
	messages: SessionRecord['message'][];
	partial: SubagentPartial;
	running: boolean;
	sessionId?: string;
}

function subagentToMessages(
	toolCallId: string,
	state: SubagentLiveState,
	model: string
): DatabaseMessage[] {
	const convId = `subagent-${toolCallId}`;
	const rows: DatabaseMessage[] = state.messages.map((item, index) =>
		message(
			convId,
			{
				id: `${convId}-msg-${index}`,
				message: item,
				parent: index > 0 ? `${convId}-msg-${index - 1}` : '',
				seq: index + 1,
				synthetic: false,
				timestamp: index + 1
			},
			model
		)
	);

	if (state.running) {
		const { partial } = state;

		if (partial.text || partial.reasoning) {
			rows.push({
				children: [],
				content: partial.text ?? '',
				convId,
				id: `${convId}-live-assistant`,
				model,
				parent: rows.at(-1)?.id ?? null,
				reasoningContent: partial.reasoning,
				role: MessageRole.ASSISTANT,
				timestamp: Date.now(),
				type: MessageType.TEXT
			});
		}

		if (partial.tool) {
			const call = partial.tool.tool_call;
			const last = rows.at(-1);

			if (!last || last.role !== MessageRole.ASSISTANT || !last.toolCalls?.includes(call.id)) {
				rows.push({
					children: [],
					content: '',
					convId,
					id: `${convId}-live-call-${call.id}`,
					model,
					parent: rows.at(-1)?.id ?? null,
					role: MessageRole.ASSISTANT,
					timestamp: Date.now(),
					toolCalls: JSON.stringify([call]),
					type: MessageType.TEXT
				});
			}

			if (partial.tool.content) {
				rows.push({
					children: [],
					content: partial.tool.content,
					convId,
					id: `${convId}-live-tool-${call.id}`,
					parent: rows.at(-1)?.id ?? null,
					role: MessageRole.TOOL,
					timestamp: Date.now(),
					toolCallId: call.id,
					type: MessageType.TEXT
				});
			}
		}
	}

	return rows;
}

/** A chat's messages as records of a new session, parents first; the root message is left out, so the first messages have no parent. */
async function importRecords(messages: DatabaseMessage[]) {
	const kept = messages.filter((m) => m.type !== MessageType.ROOT);
	const ids = new Set(kept.map((m) => m.id));
	const parentOf = (m: DatabaseMessage) => (m.parent && ids.has(m.parent) ? m.parent : '');
	const children: Record<string, DatabaseMessage[]> = {};

	for (const m of kept.toSorted((a, b) => a.timestamp - b.timestamp)) {
		(children[parentOf(m)] ??= []).push(m);
	}

	const ordered: DatabaseMessage[] = [];
	const pending = (children[''] ?? []).toReversed();

	while (pending.length > 0) {
		const m = pending.pop()!;

		ordered.push(m);
		pending.push(...(children[m.id] ?? []).toReversed());
	}

	return Promise.all(
		ordered.map(async (m) => {
			// a session keeps every attachment, whatever the model reads
			const data = await ChatService.convertDbMessageToApiChatMessageData(m, {
				audioInput: true,
				visionInput: true
			});

			return {
				id: m.id,
				message: m.kept === undefined ? data : { ...data, compaction_kept: m.kept },
				parent: parentOf(m),
				synthetic: m.isSynthetic ?? false,
				timestamp: m.timestamp,
				timings: m.timings
			};
		})
	);
}

export class ServerSessions {
	active = $state<DatabaseConversation | null>(null);

	client = new ServerAgent(this);
	connected = $state(false);
	conversations = $state<DatabaseConversation[]>([]);
	/** Why the server's agent cannot start, as the server said it; empty once it connects. */
	failure = $state('');
	inbox = $state<SessionInboxItem[]>([]);
	messages = $state<DatabaseMessage[]>([]);
	model = $state('');
	/** The server did not answer the last time it was tried; false before the first try. */
	offline = $state(false);
	permission = $state<SessionPermission | null>(null);
	question = $state<SessionQuestion | null>(null);
	/** Told the open session's background tasks, each time the server sends them; none for no session. */
	tasksListener: ((session: string, tasks: BackgroundTask[]) => void) | null = null;
	toolId = $state<string | null>(null);
	/** Undefined until the first tool request settles. */
	tools = $state<ServerToolInfo[]>();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	private byId = $derived(new Map(this.conversations.map((c) => [c.id, c])));
	// what each record of the active session was sent as, to send it again on another branch
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	private contents = new Map<string, SessionContent>();
	private deltaFrame: number | null = null;
	private models = new SvelteMap<string, string>();
	private nextRenderKey = 0;
	private optimisticId: string | null = null;
	private optimisticInboxId: number | null = null;
	private optimisticRunning = false;
	private partials = 0;
	private pendingReasoning = '';
	private pendingText = '';
	private pendingTool: { content: string; id: string } | null = null;
	private policies = loadToolPolicies();
	private records = new SvelteMap<string, DatabaseMessage>();
	private replaying = false;
	/** Maps live/optimistic ids and their promoted server record ids to one stable Svelte each-key so rows never unmount when streaming finishes. */
	private stableKeys = new SvelteMap<string, string>();
	/** Live and persisted subagent transcripts for the active session, keyed by parent tool_call_id. */
	private subagents = new SvelteMap<string, SubagentLiveState>();
	private switchTimer = $state<ReturnType<typeof setTimeout>>();

	get delayingConnectionNotice(): boolean {
		return this.switchTimer !== undefined;
	}

	/** The environment the sessions live in: the address of the chats' server, empty for the app's own. */
	get environment(): string {
		return agentServers.active?.base ?? LOCAL_ENVIRONMENT;
	}

	/** The open session shows as this browser last saw it: its server does not answer. */
	get readOnly(): boolean {
		return this.active !== null && this.offline;
	}

	async answer(option: string) {
		const pending = this.permission;

		if (!pending || !this.active) return;

		try {
			await this.client.request(SessionMethod.PERMISSION, {
				id: pending.id,
				option,
				session: this.active.id
			});

			if (this.permission === pending) this.permission = null;
		} catch (error) {
			toast.error(String(error));
		}
	}
	async answerQuestions(id: string, answers: (string | null)[]) {
		const session = this.active?.id;

		if (!session || this.question?.id !== id) return;

		await this.client.request(SessionMethod.ANSWER, { answers, id, session });

		if (this.question?.id === id) this.question = null;
	}

	async changeDelivery(item: number, delivery?: string) {
		if (!this.active) return;

		try {
			await this.client.request(
				delivery ? SessionMethod.INBOX_UPDATE : SessionMethod.INBOX_CANCEL,
				{
					delivery,
					item,
					session: this.active.id
				}
			);
		} catch (error) {
			toast.error(String(error));
		}
	}

	clear() {
		this.cancelDeltaFlush();

		if (this.optimisticRunning && this.active) chatActivityStore.localEnded(this.active.id);

		void this.client.select('');
		this.tasksListener?.('', []);
		this.model = '';
		this.active = null;
		this.messages = [];
		this.records.clear();
		this.stableKeys.clear();
		this.subagents.clear();
		this.contents.clear();
		this.permission = null;
		this.question = null;
		this.inbox = [];
		this.toolId = null;
		this.optimisticId = null;
		this.optimisticInboxId = null;
		this.optimisticRunning = false;
		this.partials = 0;
		this.replaying = false;
	}

	/** Removes any pending optimistic send rows (rolling back the pending reply on failure). */
	clearOptimistic(rollback = true) {
		const id = this.optimisticId;
		const wasRunning = this.optimisticRunning;

		this.optimisticId = null;
		this.optimisticInboxId = null;
		this.optimisticRunning = false;

		if (id) {
			const index = this.messages.findIndex((m) => m.id === id);

			if (index >= 0) this.messages.splice(index, 1);

			if (rollback) this.stableKeys.delete(id);
		}

		if (rollback && wasRunning) {
			if (this.active) {
				this.stableKeys.delete(`live-${this.active.id}-${MessageRole.ASSISTANT}`);
			}

			this.discardPartial();

			if (this.active) chatActivityStore.localEnded(this.active.id);
		}
	}

	/** What a record of the active session was sent as: its text, or its parts with the images. */
	contentOf(id: string): SessionContent {
		return this.contents.get(id);
	}

	async create(
		title: string,
		model: string,
		system: string,
		options: {
			cwd?: string;
			group?: string;
			kind?: 'session' | 'subsession' | 'subagent';
			parentId?: string;
			permissionMode?: ToolPermissionMode;
			reasoningEffort?: ReasoningEffort;
			/** Asks for a git worktree of `cwd`; the server makes none outside a repository. */
			worktree?: boolean;
		} = {}
	) {
		const meta = await this.client.request<SessionMetadata>(SessionMethod.CREATE, {
			cwd: options.cwd,
			group: options.group,
			kind: options.kind,
			model: agentInference.toSession(model),
			parent_id: options.parentId,
			permission_mode: options.permissionMode,
			reasoning: this.reasoning(model, options.reasoningEffort),
			system,
			title,
			worktree: options.worktree
		});

		this.update(meta);
		await this.select(meta.id);

		return meta.id;
	}

	/** The socket dropped: what the server listed stays up until it answers again. */
	disconnected() {
		this.cancelDeltaFlush();
		this.clearOptimistic();

		if (this.active) chatProcessingStore.setState(this.active.id, null);

		this.connected = false;
		this.offline = true;
		this.replaying = true;
	}

	event(event: SessionEvent) {
		const active = this.active;

		if (!active) return;

		switch (event.type) {
			case 'snapshot': {
				const { inbox, metadata, partial, permission } = event.data;

				this.cancelDeltaFlush();
				this.clearOptimistic();
				this.update(metadata);
				this.replaying = false;
				this.renderBranch();
				this.keepTranscript();
				this.permission = permission;
				this.question = event.data.question ?? null;
				this.inbox = inbox.filter((item) => !item.synthetic);
				this.toolId = partial.tool?.tool_call.id ?? null;

				if (partial.text || partial.reasoning || partial.tool_calls?.length) {
					const row = this.stream(MessageRole.ASSISTANT);

					row.content = partial.text ?? '';
					row.reasoningContent = partial.reasoning;
					row.toolCalls = JSON.stringify(partial.tool_calls);
				}

				if (partial.tool?.content)
					this.stream(MessageRole.TOOL, this.toolId ?? undefined).content = partial.tool.content;

				const activeSubagents = partial.subagents ?? (partial.subagent ? [partial.subagent] : []);

				for (const sub of activeSubagents) {
					if (!sub?.tool_call_id) continue;

					this.subagents.set(sub.tool_call_id, {
						messages: [...sub.messages],
						partial: { ...sub.partial },
						running: true,
						sessionId: sub.session_id
					});
				}

				chatProcessingStore.setActiveConversation(active.id);

				if (partial.timings || partial.progress) {
					chatProcessingStore.applyStreamTimings(partial.timings, partial.progress, active.id);
				} else if (metadata.status === SessionStatus.RUNNING) {
					chatProcessingStore.setState(active.id, null);
				}

				this.showPendingReply();
				this.tasksListener?.(active.id, event.data.tasks ?? []);

				break;
			}
			case 'tasks':
				this.tasksListener?.(active.id, event.data);

				break;
			case 'message': {
				const record = event.data;
				const row = message(active.id, record, this.model);

				if (row.parent) this.records.get(row.parent)?.children.push(row.id);

				this.records.set(row.id, row);
				this.contents.set(row.id, record.message.content);

				if (
					(record.subagent?.length || record.subagent_session_id) &&
					record.message.tool_call_id
				) {
					const existing = this.subagents.get(record.message.tool_call_id);

					this.subagents.set(record.message.tool_call_id, {
						messages: record.subagent ?? existing?.messages ?? [],
						partial: {},
						running: false,
						sessionId: record.subagent_session_id ?? existing?.sessionId
					});
				}

				this.countStep(row);

				if (this.replaying) break;

				if (row.role === MessageRole.USER && this.optimisticId) {
					const key = this.stableKeys.get(this.optimisticId);

					if (key) {
						this.stableKeys.set(row.id, key);
						this.stableKeys.delete(this.optimisticId);
					}
				} else if (row.role === MessageRole.ASSISTANT && this.partials > 0) {
					const liveId = `live-${active.id}-${MessageRole.ASSISTANT}`;
					const key = this.stableKeys.get(liveId);

					if (key) {
						this.stableKeys.set(row.id, key);
						this.stableKeys.delete(liveId);
					}
				}

				this.cancelDeltaFlush();
				this.clearOptimistic(false);
				this.discardPartial();

				if (!this.permission?.subagent_call_id) this.permission = null;

				this.toolId = null;
				this.inbox = this.inbox.filter((item) => item.id !== record.inbox_id);

				if (active.currNode === row.parent) this.messages.push(row);
				else
					this.messages = filterByLeafNodeId(
						[...this.records.values()],
						row.id
					) as DatabaseMessage[];

				active.currNode = row.id;

				if (row.role === MessageRole.TOOL && row.toolCallId) {
					const visual = parseLiveVisual(this.messages, row);

					if (visual?.placement === VisualPlacement.CANVAS) chatCanvasStore.openVisual(visual);
				}

				if (row.role === MessageRole.USER || row.role === MessageRole.TOOL) {
					chatProcessingStore.setState(active.id, null);
				}

				this.showPendingReply();

				break;
			}
			case 'subagent':
				this.applySubagentEvent(event.data);

				break;
			case 'text':
				this.pendingText += event.data.delta;
				this.scheduleDeltaFlush();

				break;
			case 'reasoning':
				this.pendingReasoning += event.data.delta;
				this.scheduleDeltaFlush();

				break;
			case 'timings':
				if (this.replaying) break;

				chatProcessingStore.setActiveConversation(active.id);
				chatProcessingStore.applyStreamTimings(event.data.timings, event.data.progress, active.id);

				break;
			case 'tool_call_delta':
				this.flushDeltas();
				this.stream(MessageRole.ASSISTANT).toolCalls = JSON.stringify(event.data.tool_calls);

				break;
			case 'tool_call':
				this.toolId = event.data.tool_call.id;

				break;
			case 'tool_update':
				if (
					this.permission &&
					!this.permission.subagent_call_id &&
					this.permission.tool_call.id === event.data.tool_call.id
				) {
					this.permission = null;
				}

				this.pendingTool = {
					content: event.data.content ?? '',
					id: event.data.tool_call.id
				};
				this.scheduleDeltaFlush();

				break;
			case 'question':
				this.flushDeltas();
				this.question = event.data;

				break;
			case 'question_answered':
				if (this.question?.id === event.data.id) this.question = null;

				break;
			case 'permission':
				this.flushDeltas();
				this.permission = event.data;

				break;
			case 'permission_answered':
				if (this.permission?.id === event.data.id) this.permission = null;

				break;
			case 'inbox_added':
				if (event.data.synthetic) break;

				if (this.optimisticId && this.optimisticInboxId === null) {
					this.optimisticInboxId = event.data.id;

					break;
				}

				this.inbox.push(event.data);

				break;
			case 'inbox_updated':
				this.inbox = this.inbox.map((item) =>
					item.id === event.data.id ? { ...item, ...event.data } : item
				);

				break;
			case 'inbox_cancelled':
				if (event.data.id === this.optimisticInboxId) {
					this.clearOptimistic();

					break;
				}

				this.inbox = this.inbox.filter((item) => item.id !== event.data.id);

				break;
			case 'input_error':
				this.clearOptimistic();
				toast.error(event.data.message);

				break;
			case 'error':
			case 'done':
				if (event.type === 'error') toast.error(event.data.message);

				this.cancelDeltaFlush();
				this.clearOptimistic(false);
				this.stableKeys.delete(`live-${active.id}-${MessageRole.ASSISTANT}`);
				this.discardPartial();
				this.permission = null;
				this.question = null;
				this.toolId = null;
				this.stopRunningSubagents();
				chatProcessingStore.setState(active.id, null);
				chatActivityStore.localEnded(active.id);

				break;
		}
	}

	/** A session as an exported chat with all its messages; it keeps its group by name and no mark of the server. */
	async exported(
		session: DatabaseConversation,
		client = this.client,
		textOnly = false
	): Promise<ExportedConversation | undefined> {
		const { id } = session;
		const records = await client.request<SessionRecord[]>(SessionMethod.HISTORY, { session: id });
		const model = this.models.get(id) ?? '';
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const rows = new Map<string, DatabaseMessage>();

		for (const record of records) {
			const row = message(id, record, model);

			if (textOnly && Array.isArray(record.message.content)) {
				row.content = record.message.content
					.filter(
						(part) =>
							part.text &&
							!Object.values(AttachmentLabel).some((label) =>
								part.text?.startsWith(`\n\n--- ${label}: `)
							)
					)
					.map((part) => part.text)
					.join('');
			}

			if (row.parent) rows.get(row.parent)?.children.push(row.id);

			rows.set(row.id, row);
		}

		const { groupId, ...conv } = $state.snapshot(session);

		// where the session lived, and its place among that server's rows, mean nothing elsewhere
		return {
			conv: {
				...conv,
				environment: undefined,
				order: undefined,
				server: undefined,
				worktree: undefined
			},
			group: groupId ? { id: groupId, name: groupId } : undefined,
			messages: [...rows.values()]
		};
	}

	failed(message: string) {
		this.failure = message;
	}

	/** Whether a chat is a session of this server's agent, not one of the browser's own. */
	has(id: string): boolean {
		return this.byId.has(id) || this.active?.id === id;
	}

	history(id: string) {
		return this.active?.id === id ? [...this.records.values()] : [];
	}

	/** Makes a chat, e.g. an exported one, a new session of this server's agent, with its branches. */
	async imported(item: ExportedConversation, model: string): Promise<DatabaseConversation> {
		const { conv } = item;
		const messages = await importRecords(item.messages);
		const meta = await this.client.request<SessionMetadata>(SessionMethod.CREATE, {
			archived: conv.archived,
			auto_compact: conv.autoCompact,
			cwd: conv.cwd,
			group: item.group?.name,
			head: conv.currNode && messages.some((m) => m.id === conv.currNode) ? conv.currNode : '',
			messages,
			model: agentInference.toSession(model),
			permission_mode: conv.permissionMode,
			pinned: conv.pinned,
			reasoning: this.reasoning(model, conv.reasoningEffort),
			title: conv.name,
			updated: conv.lastModified
		});

		this.update(meta);

		return sessionConversation(meta, this.environment, this.policies[meta.id]);
	}

	list(sessions: SessionMetadata[]) {
		const visible = sessions.filter((s) => !s.hidden);

		clearTimeout(this.switchTimer);
		this.switchTimer = undefined;
		this.connected = true;
		this.failure = '';
		this.offline = false;
		this.models = new SvelteMap(visible.map((s) => [s.id, agentInference.fromSession(s.model)]));
		for (const previous of this.conversations) chatActivityStore.localEnded(previous.id);
		for (const s of visible)
			if (s.status === SessionStatus.RUNNING) chatActivityStore.markLocal(s.id);
		this.conversations = visible.map((s) =>
			sessionConversation(s, this.environment, this.policies[s.id])
		);
		void this.loadTools();
		void agentInference.connect(this.client);
	}

	/** Lists the agent's tools again, e.g. after its MCP servers change. */
	async loadTools() {
		try {
			this.tools = await this.client.request<ServerToolInfo[]>(SessionMethod.TOOLS);
		} catch {
			// asked again with the next connection
			this.tools = [];
		}
	}

	modelOf(id: string) {
		return this.models.get(id);
	}

	/** A nested session may use an ancestor's checkout as its cwd. Keep the actual cwd for tools. */
	projectFolder(session?: DatabaseConversation | null): string | undefined {
		if (!session?.cwd || !session.parentSessionId) return session?.cwd;

		const seen = new SvelteSet<string>([session.id]);

		let folder = session.cwd;
		let parentId: string | undefined = session.parentSessionId;

		while (parentId && !seen.has(parentId)) {
			seen.add(parentId);
			const parent = this.byId.get(parentId);

			if (!parent || parent.environment !== session.environment) break;

			if (parent.worktree === folder && parent.cwd) folder = parent.cwd;

			parentId = parent.parentSessionId;
		}

		return folder;
	}

	reasoning(
		model: string,
		choice?: ReasoningEffort,
		explicit = false
	): SessionMetadata['reasoning'] {
		if (!choice || choice === ReasoningEffort.DEFAULT) return undefined;

		const props = modelsStore.props;

		if (
			!explicit &&
			!props.checkModelSupportsThinking(model) &&
			!props.getReasoningEfforts(model).length
		)
			return undefined;

		const effort = props.resolveReasoningEffort(model, choice);

		if (props.getReasoningEfforts(model).includes(effort) || effort === ReasoningEffort.OFF)
			return { effort };

		return { budget: REASONING_EFFORT_TOKENS[effort], effort };
	}

	remove(id: string) {
		void SessionTranscriptsService.forget(id);
		chatSidePanelStore.forget([id]);
		this.setToolPolicy(id, null);
		this.models.delete(id);
		this.conversations = this.conversations.filter((c) => c.id !== id);
		chatActivityStore.localEnded(id);

		if (this.active?.id === id) this.clear();
	}

	/** Stable render key for `{#each}` so an optimistic or streaming row is not unmounted when its server record arrives. */
	renderKeyOf(id: string): string {
		return this.stableKeys.get(id) ?? id;
	}

	/** Drops a server's state before the socket opens on another; its tools stay until the next server's replace them, so lists do not flash empty. */
	reset() {
		clearTimeout(this.switchTimer);
		this.switchTimer = setTimeout(() => {
			this.switchTimer = undefined;
		}, ENVIRONMENT_SWITCH_NOTICE_DELAY_MS);

		agentInference.reset();

		this.client.close();
		this.clear();
		for (const previous of this.conversations) chatActivityStore.localEnded(previous.id);
		this.conversations = [];
		this.models.clear();
		this.connected = false;
		this.failure = '';
		this.offline = false;
	}

	async select(id: string) {
		if (this.active?.id === id) return true;

		this.clear();
		this.active = this.conversations.find((c) => c.id === id) ?? null;

		if (!this.active) return false;

		chatProcessingStore.setActiveConversation(this.active.id);
		this.model = this.models.get(id) ?? '';
		this.replaying = true;
		// Paint the cached transcript immediately while WebSocket SUBSCRIBE catches up from the server.
		void SessionTranscriptsService.get(id).then((cached) => {
			if (
				this.active?.id === id &&
				this.replaying &&
				this.messages.length === 0 &&
				cached.length > 0
			) {
				this.messages = cached;
			}
		});
		await this.client.select(id);

		return true;
	}

	/** Opens a session whose server does not answer as last shown; the client keeps asking, so it is live again once the server is back. */
	async selectKept(session: DatabaseConversation) {
		this.clear();
		this.active = session;
		chatProcessingStore.setActiveConversation(session.id);
		this.replaying = true;
		void this.client.select(session.id).catch(() => {});

		const messages = await SessionTranscriptsService.get(session.id);

		if (this.active?.id === session.id && !this.connected) this.messages = messages;

		return true;
	}

	/** Keeps the tools switched off in a session, or forgets them with `null`. */
	setToolPolicy(id: string, policy: SessionToolPolicy | null) {
		if (policy) this.policies[id] = { ...this.policies[id], ...policy };
		else delete this.policies[id];

		saveToolPolicies(this.policies);

		if (!policy) return;

		this.conversations = this.conversations.map((c) => (c.id === id ? { ...c, ...policy } : c));

		if (this.active?.id === id) this.active = { ...this.active, ...policy };
	}

	/**
	 * Immediately shows a sent user message and its pending reply row before the server echoes it
	 * back over the socket, so the reply's min-height is present when the send glide runs.
	 */
	showOptimisticUserMessage(sessionId: string, content: string, extras?: DatabaseMessageExtra[]) {
		const active = this.active;

		if (
			!active ||
			active.id !== sessionId ||
			this.replaying ||
			this.partials > 0 ||
			chatActivityStore.isLocal(sessionId)
		) {
			return;
		}

		this.clearOptimistic();
		const id = `optimistic-${sessionId}`;

		this.stableKeys.set(id, `live-key-${++this.nextRenderKey}`);
		this.optimisticId = id;
		this.optimisticInboxId = null;
		this.optimisticRunning = true;
		chatProcessingStore.setState(sessionId, null);
		chatActivityStore.markLocal(sessionId);
		this.messages.push({
			children: [],
			content,
			convId: sessionId,
			extra: extras && extras.length > 0 ? extras : undefined,
			id,
			parent: active.currNode,
			role: MessageRole.USER,
			timestamp: Date.now(),
			type: MessageType.TEXT
		});
		this.stream(MessageRole.ASSISTANT);
	}

	/** Live or persisted child conversation of a `subagent` tool call, if known. */
	subagentTranscript(toolCallId: string | undefined): SubagentTranscript | null {
		if (!toolCallId) return null;

		const state = this.subagents.get(toolCallId);

		if (!state) return null;

		return {
			messages: subagentToMessages(toolCallId, state, this.model),
			running: state.running,
			sessionId: state.sessionId
		};
	}

	update(meta: SessionMetadata) {
		if (meta.hidden) {
			this.conversations = this.conversations.filter((c) => c.id !== meta.id);

			return;
		}

		const model = agentInference.fromSession(meta.model);

		this.models.set(meta.id, model);
		const item = sessionConversation(meta, this.environment, this.policies[meta.id]);

		this.conversations = [item, ...this.conversations.filter((c) => c.id !== meta.id)].sort(
			(a, b) => b.lastModified - a.lastModified
		);

		if (meta.status === SessionStatus.RUNNING) {
			if (this.active?.id === meta.id) this.optimisticRunning = false;

			chatActivityStore.markLocal(meta.id);
		} else if (!(this.optimisticRunning && this.active?.id === meta.id)) {
			chatActivityStore.localEnded(meta.id);
		}

		if (this.active?.id === meta.id) {
			const changed = this.active.currNode !== item.currNode;

			this.active = item;
			this.model = model;

			if (changed && !this.replaying) this.renderBranch();

			this.showPendingReply();

			// a turn ended: what it left is what the session shows next time
			if (meta.status !== SessionStatus.RUNNING && !this.replaying) this.keepTranscript();
		}
	}

	private applySubagentEvent(ev: SubagentStreamEvent) {
		const id = ev.tool_call_id;

		if (!id) return;

		if (ev.event === 'start') {
			this.subagents.set(id, {
				messages: [ev.message],
				partial: {},
				running: true,
				sessionId: ev.session_id
			});

			return;
		}

		const prev = this.subagents.get(id) ?? {
			messages: [],
			partial: {},
			running: true,
			sessionId: ev.session_id
		};
		const sessionId = ev.session_id ?? prev.sessionId;

		switch (ev.event) {
			case 'text':
				this.subagents.set(id, {
					...prev,
					partial: { ...prev.partial, text: (prev.partial.text ?? '') + ev.delta },
					running: true,
					sessionId
				});

				break;
			case 'reasoning':
				this.subagents.set(id, {
					...prev,
					partial: { ...prev.partial, reasoning: (prev.partial.reasoning ?? '') + ev.delta },
					running: true,
					sessionId
				});

				break;
			case 'tool_call':
				this.subagents.set(id, {
					...prev,
					partial: { ...prev.partial, tool: { tool_call: ev.tool_call } },
					running: true,
					sessionId
				});

				break;
			case 'tool_update':
				this.subagents.set(id, {
					...prev,
					partial: {
						...prev.partial,
						tool: { content: ev.content, tool_call: ev.tool_call }
					},
					running: true,
					sessionId
				});

				break;
			case 'message':
				this.subagents.set(id, {
					messages: [...prev.messages, ev.message],
					partial: {},
					running: true,
					sessionId
				});

				break;
		}
	}

	private cancelDeltaFlush() {
		if (this.deltaFrame !== null && typeof cancelAnimationFrame === 'function') {
			cancelAnimationFrame(this.deltaFrame);
		}

		this.deltaFrame = null;
		this.pendingText = '';
		this.pendingReasoning = '';
		this.pendingTool = null;
	}

	/** Adds a turn step to the totals of the turn's first assistant message, which shows the statistics of the whole turn. */
	private countStep(row: DatabaseMessage) {
		const isStep = (node?: DatabaseMessage): node is DatabaseMessage =>
			node?.role === MessageRole.ASSISTANT || node?.role === MessageRole.TOOL;
		const parentOf = (node: DatabaseMessage) =>
			node.parent ? this.records.get(node.parent) : undefined;
		const previous = parentOf(row);

		if (!isStep(row) || !isStep(previous)) return;

		let root: DatabaseMessage | undefined;
		let before = previous;

		for (let node: DatabaseMessage | undefined = previous; isStep(node); node = parentOf(node)) {
			if (node.role === MessageRole.ASSISTANT) root = node;

			before = node;
		}

		const own = root?.timings;

		if (!root || !own) return;

		const totals = own.agentic ?? {
			llm: {
				predicted_ms: own.predicted_ms ?? 0,
				predicted_n: own.predicted_n ?? 0,
				prompt_ms: own.prompt_ms ?? 0,
				prompt_n: own.prompt_n ?? 0
			},
			toolCallsCount: 0,
			toolsMs: 0,
			turns: 1
		};
		const isTool = row.role === MessageRole.TOOL;
		const step = row.timings;
		const timings = {
			...own,
			agentic: {
				...totals,
				llm: step
					? {
							predicted_ms: totals.llm.predicted_ms + (step.predicted_ms ?? 0),
							predicted_n: totals.llm.predicted_n + (step.predicted_n ?? 0),
							prompt_ms: totals.llm.prompt_ms + (step.prompt_ms ?? 0),
							prompt_n: totals.llm.prompt_n + (step.prompt_n ?? 0)
						}
					: totals.llm,
				toolCallsCount: totals.toolCallsCount + (isTool ? 1 : 0),
				// a record is written when its step ends: a tool ran since the record before it
				toolsMs: totals.toolsMs + (isTool ? Math.max(0, row.timestamp - previous.timestamp) : 0),
				totalMs: row.timestamp - (parentOf(before)?.timestamp ?? root.timestamp),
				turns: totals.turns + (isTool ? 0 : 1)
			}
		};
		const rootId = root.id;
		const shown = this.messages.find((m) => m.id === rootId);

		root.timings = timings;

		if (shown) shown.timings = timings;
	}

	private discardPartial() {
		if (this.partials > 0) {
			this.messages.splice(this.messages.length - this.partials, this.partials);
			this.partials = 0;
		}
	}

	private flushDeltas() {
		const text = this.pendingText;
		const reasoning = this.pendingReasoning;
		const tool = this.pendingTool;

		this.cancelDeltaFlush();

		if (!this.active) return;

		if (text || reasoning) {
			const row = this.stream(MessageRole.ASSISTANT);

			if (text) row.content += text;

			if (reasoning) row.reasoningContent = (row.reasoningContent ?? '') + reasoning;
		}

		if (tool) {
			this.stream(MessageRole.TOOL, tool.id).content = tool.content;
		}
	}

	/** Keeps what the open session shows, to read it while its server does not answer. */
	private keepTranscript() {
		if (!this.active) return;

		void SessionTranscriptsService.keep(this.active.id, $state.snapshot(this.messages));
	}

	private renderBranch() {
		const head = this.active?.currNode;

		this.cancelDeltaFlush();
		this.stableKeys.clear();
		this.optimisticId = null;
		this.optimisticInboxId = null;
		this.optimisticRunning = false;
		// no head is a branch moved back to before the first message, not the latest branch
		this.messages = head
			? (filterByLeafNodeId([...this.records.values()], head) as DatabaseMessage[])
			: [];
		this.partials = 0;
	}

	private scheduleDeltaFlush() {
		if (this.deltaFrame !== null) return;

		if (typeof requestAnimationFrame === 'function') {
			this.deltaFrame = requestAnimationFrame(() => {
				this.deltaFrame = null;
				this.flushDeltas();
			});
		} else {
			this.flushDeltas();
		}
	}

	/** A running turn shows its reply row before the first token, so the model load and the prompt processing have a status. */
	private showPendingReply() {
		const active = this.active;

		if (!active || this.replaying || this.partials > 0) return;

		if (!chatActivityStore.isLocal(active.id)) return;

		if (this.messages.at(-1)?.role !== MessageRole.USER) return;

		this.stream(MessageRole.ASSISTANT);
	}

	private stopRunningSubagents() {
		for (const [id, state] of this.subagents) {
			if (state.running) this.subagents.set(id, { ...state, partial: {}, running: false });
		}
	}

	private stream(role: MessageRole, toolCallId?: string) {
		const active = this.active!;
		const start = Math.max(0, this.messages.length - this.partials);

		for (let i = this.messages.length - 1; i >= start; i--) {
			const existing = this.messages[i];

			if (existing.role === role && existing.toolCallId === toolCallId) {
				return existing;
			}
		}

		const id = `live-${active.id}-${role}${toolCallId ? `-${toolCallId}` : ''}`;

		if (!this.stableKeys.has(id)) {
			this.stableKeys.set(id, `live-key-${++this.nextRenderKey}`);
		}

		const row: DatabaseMessage = {
			children: [],
			content: '',
			convId: active.id,
			id,
			model: this.model,
			parent: active.currNode,
			role,
			timestamp: Date.now(),
			toolCallId,
			type: MessageType.TEXT
		};

		this.messages.push(row);
		this.partials++;

		return this.messages[this.messages.length - 1];
	}
}

export const serverSessions = new ServerSessions();
