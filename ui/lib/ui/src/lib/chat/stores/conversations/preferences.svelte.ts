/**
 * ConversationPreferences - Per-chat options with global fallback
 *
 * Owns the options that resolve per conversation: the tool policy (disabled
 * categories and tool keys), reasoning effort, and the working directory.
 * Tool picks made on the empty new-chat screen edit the global defaults
 * directly (they seed every newly created conversation); cwd and reasoning
 * effort are buffered as pending state and threaded into the next created
 * conversation by the host.
 * Created and owned by conversationsStore; the host owns the conversation
 * rows these options persist onto.
 */

import {
	NEW_CHAT_CWD_LOCALSTORAGE_KEY,
	REASONING_EFFORT_DEFAULT_LOCALSTORAGE_KEY
} from '#lib/chat/constants/index.ts';
import {
	MessageRole,
	ReasoningEffort,
	ToolPermissionMode,
	ToolSource
} from '#lib/chat/enums/index.ts';
import { DatabaseService } from '#lib/chat/services/database.service.ts';
import { WorktreeService } from '#lib/chat/services/worktree.service.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { harnessStore } from '#lib/chat/stores/harness.svelte.ts';
import { permissionsStore } from '#lib/chat/stores/permissions.svelte.ts';
import { toolsStore } from '#lib/chat/stores/tools.svelte.ts';
import type {
	DatabaseMessage,
	DatabaseSession,
	ToolEntry,
	ToolGroup
} from '#lib/chat/types/index.ts';
import {
	foldersOf,
	readStoredJson,
	readStoredText,
	usesWorktrees,
	writeStoredJson
} from '#lib/chat/utils/index.ts';

/** Each folder once, trimmed, in the order given. */
function uniqueFolders(folders: readonly string[]): string[] {
	return [...new Set(folders.map((folder) => folder.trim()).filter(Boolean))];
}

/** The folders kept for the next new chat: a JSON list, or one plain path kept before the list. */
function readStoredFolders(): string[] {
	const stored = readStoredJson(NEW_CHAT_CWD_LOCALSTORAGE_KEY);

	if (Array.isArray(stored)) return uniqueFolders(stored.filter((f) => typeof f === 'string'));

	const path = readStoredText(NEW_CHAT_CWD_LOCALSTORAGE_KEY);

	return stored === undefined && path ? [path] : [];
}

/** Load reasoning effort default from localStorage, DEFAULT defers to the server */
function loadReasoningEffortDefault(): ReasoningEffort {
	if (typeof globalThis.localStorage === 'undefined') return ReasoningEffort.DEFAULT;

	try {
		const raw = localStorage.getItem(REASONING_EFFORT_DEFAULT_LOCALSTORAGE_KEY);

		return (raw as ReasoningEffort) || ReasoningEffort.DEFAULT;
	} catch {
		return ReasoningEffort.DEFAULT;
	}
}

/** Persist reasoning effort default to localStorage */
function saveReasoningEffortDefault(effort: ReasoningEffort): void {
	if (typeof globalThis.localStorage === 'undefined') return;

	localStorage.setItem(REASONING_EFFORT_DEFAULT_LOCALSTORAGE_KEY, effort);
}

/**
 * The slice of conversationsStore the preferences read and write. Kept narrow
 * on purpose so they cannot reach around the host's full surface;
 * conversationsStore implements this structurally.
 */
export interface ConversationsPreferencesHost {
	activeConversation: DatabaseSession | null;
	activeMessages: DatabaseMessage[];
	conversations: DatabaseSession[];
	applyConversationUpdate(id: string, updates: Partial<DatabaseSession>): void;
}

/**
 * Effective disabled tool keys: the active conversation row, or the global
 * defaults when there is no conversation. An existing row with an unset
 * field has an empty policy, not a fallback to defaults.
 */
function buildDisabledTools(conv: DatabaseSession | null): Set<string> {
	return new Set(conv ? (conv.disabledTools ?? []) : [...toolsStore.disabledTools]);
}

/**
 * Effective disabled tool categories: the active conversation row, or the
 * global defaults when there is no conversation. An existing row with an
 * unset field has an empty policy, not a fallback to defaults.
 */
function buildDisabledToolCategories(conv: DatabaseSession | null): Set<ToolSource> {
	return new Set(
		conv ? (conv.disabledToolCategories ?? []) : [...toolsStore.disabledToolCategories]
	);
}

export class ConversationPreferences {
	/**
	 * Folders picked on the empty new-chat screen, before any conversation
	 * exists. Consumed by `createConversation()`; `chatStore.sendMessage()`
	 * records them into chat history as a synthetic message on first send.
	 * Dropped by `loadConversation` so they can't bleed onto an unrelated chat, and
	 * back from storage on the next new-chat screen: every new chat starts in the
	 * folders last picked there, until they are cleared there.
	 */
	pendingFolders = $state<string[]>(readStoredFolders());

	/**
	 * Group the chat about to start goes into, picked before any conversation
	 * exists. Consumed by `createConversation()` so the first send lands in
	 * that group. Unlike `pendingCwd` it outlives `resetPending()`, so leaving
	 * the new-chat tab and coming back keeps it; `openNewChat()` clears it.
	 */
	pendingGroupId = $state<string | null>(null);

	/** Global (non-conversation-specific) reasoning effort default */
	pendingReasoningEffort = $state<ReasoningEffort>(loadReasoningEffortDefault());

	/** Tool changes waiting for the user to accept a full re-prefill, applied in order. */
	pendingToolChanges = $state<Array<() => Promise<void>>>([]);

	// accepted for this conversation until its next message
	private toolChangeAccepted: { conversationId: string; messageCount: number } | null = null;

	private get _disabledToolCategories(): Set<ToolSource> {
		return buildDisabledToolCategories(this.host.activeConversation);
	}

	// Tool Policy

	// getters, not $derived fields: lazy evaluation keeps them off the class
	// field initialization order (host is assigned by the constructor), and
	// reads of the underlying $state stay tracked in reactive contexts
	private get _disabledTools(): Set<string> {
		return buildDisabledTools(this.host.activeConversation);
	}

	/** The folders of the active conversation, or the ones picked for the next new chat. */
	get folders(): string[] {
		const active = this.host.activeConversation;

		return active ? foldersOf(active) : this.pendingFolders;
	}

	/** The first folder picked on the new-chat screen: the one the next chat's tools run in. */
	get pendingCwd(): string | null {
		return this.pendingFolders[0] ?? null;
	}

	/** llama-server's own tools are served and on in a conversation, by default the active one. */
	areServerToolsOn(conversation = this.host.activeConversation): boolean {
		return (
			toolsStore.serverTools.length > 0 &&
			!buildDisabledToolCategories(conversation).has(ToolSource.SERVER)
		);
	}

	cancelToolChanges(): void {
		this.pendingToolChanges = [];
	}

	async confirmToolChanges(): Promise<void> {
		const changes = this.pendingToolChanges;

		this.pendingToolChanges = [];

		if (this.host.activeConversation) {
			this.toolChangeAccepted = {
				conversationId: this.host.activeConversation.id,
				messageCount: this.host.activeMessages.length
			};
		}

		for (const apply of changes) await apply();
	}

	constructor(private host: ConversationsPreferencesHost) {}

	/** Effective disabled tool categories for the current context, captured at flow start. */
	getDisabledToolCategories(): ToolSource[] {
		return [...this._disabledToolCategories];
	}

	/** Effective disabled tool keys for the current context, captured at flow start. */
	getDisabledTools(): string[] {
		return [...this._disabledTools];
	}

	/**
	 * Gets the effective reasoning effort for the active conversation.
	 * Returns the conversation override if set, otherwise the global default.
	 * DEFAULT means no override is sent and the server decides.
	 */
	getReasoningEffort(): ReasoningEffort {
		if (this.host.activeConversation) {
			if (this.host.activeConversation.reasoningEffort !== undefined) {
				return this.host.activeConversation.reasoningEffort;
			}

			// conversations created before the tri-state store an explicit
			// opt-out only as thinkingEnabled = false
			if (this.host.activeConversation.thinkingEnabled === false) {
				return ReasoningEffort.OFF;
			}
		}

		return this.pendingReasoningEffort;
	}

	/** Defaults snapshot for seeding a newly created conversation. */
	getToolPolicySnapshot(): { disabledTools?: string[]; disabledToolCategories?: ToolSource[] } {
		const disabledTools = [...toolsStore.disabledTools];
		const disabledToolCategories = [...toolsStore.disabledToolCategories];

		return {
			disabledToolCategories: disabledToolCategories.length ? disabledToolCategories : undefined,
			disabledTools: disabledTools.length ? disabledTools : undefined
		};
	}

	hasEnabledCwdTools(): boolean {
		// a coding agent always works in a folder, whichever of its tools are on
		if (harnessStore.isHosted) return true;

		return toolsStore.hasEnabledCwdTools(this._disabledTools, this._disabledToolCategories);
	}

	isCategoryEnabled(source: ToolSource): boolean {
		return !this._disabledToolCategories.has(source);
	}

	/** Group checkbox state: the category flag, or the group key for a group with an id. */
	isGroupChecked(group: ToolGroup): boolean {
		return group.serverId
			? this.isServerToolsEnabled(group.serverId, group.source)
			: this.isCategoryEnabled(group.source);
	}

	/**
	 * State of a tool group with an id: one key disables all of the group's
	 * tools. The source defaults to MCP, whose groups are its servers.
	 */
	isServerToolsEnabled(serverId: string, source: ToolSource = ToolSource.MCP): boolean {
		return this.isToolEnabled(toolsStore.getGroupKey(source, serverId));
	}

	/** Effective state: own key, group key, and category all on. */
	isToolActive(entry: ToolEntry): boolean {
		return toolsStore.isEntryEnabled(entry, this._disabledTools, this._disabledToolCategories);
	}

	/** Own-level state: the tool key itself, ignoring category and group. */
	isToolEnabled(key: string): boolean {
		return !this._disabledTools.has(key);
	}

	/** True when a parent level (category or group) disables this entry. */
	isToolParentDisabled(entry: ToolEntry): boolean {
		if (!this.isCategoryEnabled(entry.source)) return true;

		return !!entry.serverId && !this.isServerToolsEnabled(entry.serverId, entry.source);
	}

	/**
	 * The permission mode in force in a conversation, the active one by default: the one picked
	 * while llama-server's own tools are on, Auto otherwise, so the MCP servers alone always ask as
	 * before.
	 */
	permissionMode(conversation = this.host.activeConversation): ToolPermissionMode {
		return this.areServerToolsOn(conversation) ? permissionsStore.mode : ToolPermissionMode.AUTO;
	}

	/** Reload persisted defaults, e.g. when the active conversation is cleared. */
	resetPending(): void {
		this.pendingReasoningEffort = loadReasoningEffortDefault();
		this.pendingFolders = readStoredFolders();
	}

	/**
	 * Sets the folders the active conversation works in, the first the one its tools run in; an
	 * empty list clears them, which restores the picker's empty state. A session started with the
	 * Worktree box ticked gets a worktree for each folder new to it, and its tools move to the first
	 * folder's.
	 *
	 * On the empty new-chat screen (no active conversation yet), the folders
	 * are buffered into `pendingFolders` so the user can pick before
	 * sending the first message; `createConversation()` consumes them.
	 *
	 * @param folders - Absolute server-side paths, in order
	 */
	async setFolders(folders: readonly string[]): Promise<void> {
		const list = uniqueFolders(folders);
		const active = this.host.activeConversation;

		// No chat yet - buffer for the first chat the user creates.
		if (!active) {
			this.pendingFolders = list;
			writeStoredJson(NEW_CHAT_CWD_LOCALSTORAGE_KEY, list);

			return;
		}

		const updates: Partial<DatabaseSession> = {
			cwd: list[0],
			folders: list.length > 1 ? list : undefined
		};

		if (usesWorktrees(active)) {
			const worktrees = { ...active.worktrees };

			// a session from before the map has its first folder's worktree alone
			if (active.cwd && active.worktree) worktrees[active.cwd] ??= active.worktree;

			for (const folder of list) {
				if (worktrees[folder]) continue;

				const worktree = await WorktreeService.create(folder, active.id);

				if (worktree) worktrees[folder] = worktree;
			}

			updates.worktrees = worktrees;
			updates.worktree = list[0] ? worktrees[list[0]] : undefined;
		}

		this.host.applyConversationUpdate(active.id, updates);
		await DatabaseService.updateSession(active.id, updates);
		this.pendingFolders = [];
	}

	// Working Directory

	/**
	 * Sets the reasoning effort for the active conversation.
	 * If no conversation exists, stores the global default.
	 * @param effort - The effort level ('default' | 'off' | 'low' | 'medium' | 'high' | 'max')
	 */
	async setReasoningEffort(effort: ReasoningEffort): Promise<void> {
		if (!this.host.activeConversation) {
			this.pendingReasoningEffort = effort;
			saveReasoningEffortDefault(effort);

			return;
		}

		this.host.applyConversationUpdate(this.host.activeConversation.id, {
			reasoningEffort: effort
		});

		await DatabaseService.updateSession(this.host.activeConversation.id, {
			reasoningEffort: effort
		});
	}

	// Reasoning Effort

	async toggleCategory(source: ToolSource): Promise<void> {
		await this.guardToolChange(() => this.applyToggleCategory(source));
	}

	async toggleGroup(group: ToolGroup): Promise<void> {
		if (group.serverId) {
			await this.toggleServerTools(group.serverId, group.source);
		} else {
			await this.toggleCategory(group.source);
		}
	}

	/** Toggle a tool group with an id; the source defaults to MCP, as in `isServerToolsEnabled`. */
	async toggleServerTools(serverId: string, source: ToolSource = ToolSource.MCP): Promise<void> {
		await this.toggleTool(toolsStore.getGroupKey(source, serverId));
	}

	async toggleTool(key: string): Promise<void> {
		await this.guardToolChange(() => this.applyToggleTool(key));
	}

	private async applyToggleCategory(source: ToolSource): Promise<void> {
		const conv: DatabaseSession | null = this.host.activeConversation;

		if (!conv) {
			toolsStore.toggleCategory(source);

			return;
		}

		const next = buildDisabledToolCategories(conv);

		if (next.has(source)) next.delete(source);
		else next.add(source);

		await this.persistDisabledToolCategories(next);
	}

	private async applyToggleTool(key: string): Promise<void> {
		const conv: DatabaseSession | null = this.host.activeConversation;

		if (!conv) {
			toolsStore.toggleTool(key);

			return;
		}

		const next = buildDisabledTools(conv);

		if (next.has(key)) next.delete(key);
		else next.add(key);

		await this.persistDisabledTools(next);
	}

	/**
	 * Tools go at the start of the context: once the model has answered, changing them makes the
	 * next message process the whole conversation again, so the change waits for the user's yes.
	 */
	private async guardToolChange(apply: () => Promise<void>): Promise<void> {
		const conv = this.host.activeConversation;
		const messages = this.host.activeMessages;
		const accepted =
			this.toolChangeAccepted?.conversationId === conv?.id &&
			this.toolChangeAccepted?.messageCount === messages.length;
		const hasStarted = messages.some((message) => message.role === MessageRole.ASSISTANT);

		if (!conv || !hasStarted || accepted) return apply();

		this.pendingToolChanges = [...this.pendingToolChanges, apply];
	}

	private async persistDisabledToolCategories(disabled: Set<ToolSource>): Promise<void> {
		const conv = this.host.activeConversation;

		if (!conv) return;

		const disabledToolCategories = disabled.size ? [...disabled] : undefined;

		this.host.applyConversationUpdate(conv.id, { disabledToolCategories });

		await DatabaseService.updateSession(conv.id, { disabledToolCategories });
	}

	private async persistDisabledTools(disabled: Set<string>): Promise<void> {
		const conv = this.host.activeConversation;

		if (!conv) return;

		const disabledTools = disabled.size ? [...disabled] : undefined;

		this.host.applyConversationUpdate(conv.id, { disabledTools });

		await DatabaseService.updateSession(conv.id, { disabledTools });
	}
}
