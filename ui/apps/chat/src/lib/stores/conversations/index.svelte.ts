/**
 * conversationsStore - Conversation lifecycle, persistence and navigation
 *
 * Owns conversation CRUD, message tree navigation, import/export and title
 * management, persisted through DatabaseService. Per-chat options (MCP
 * overrides, reasoning effort, cwd) live in ConversationPreferences,
 * composed as {@link ConversationsStore.preferences}.
 */
import {
	LOCAL_ENVIRONMENT,
	NEW_CHAT_TAB_ID,
	ROUTES,
	SETTINGS_KEYS,
	WORKTREE_KEPT_MESSAGE
} from '#lib/constants/index.ts';
import { MessageRole, SessionMethod, WorktreeRemoval } from '#lib/enums/index.ts';
import { ConversationTransferService } from '#lib/services/conversation-transfer.service.ts';
import { DatabaseService } from '#lib/services/database.service.ts';
import { RouterService } from '#lib/services/router.service.ts';
import type { ServerAgent, SessionMetadata } from '#lib/services/server-agent.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { draftMessagesStore } from '#lib/stores/chat/drafts.svelte.ts';
import {
	ConversationPreferences,
	type ConversationsPreferencesHost
} from '#lib/stores/conversations/preferences.svelte.ts';
import { environmentSessions } from '#lib/stores/environment-sessions.svelte.ts';
import { groupsStore } from '#lib/stores/groups.svelte.ts';
import { modelsStore } from '#lib/stores/models/index.svelte.ts';
import { permissionsStore } from '#lib/stores/permissions.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import { tabsStore } from '#lib/stores/tabs.svelte.ts';
import {
	collectForkFamily,
	conversationOrderBetween,
	type ConversationTreeItem,
	filterByLeafNodeId,
	findLeafNode,
	generateConversationTitle
} from '#lib/utils/index.ts';
import { goto } from '#lib/utils/navigation.ts';
import { browser } from '$app/env';
import { resolve } from '$app/paths';
import { SvelteSet } from 'svelte/reactivity';
import { toast } from 'svelte-sonner';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

class ConversationsStore implements ConversationsPreferencesHost {
	/** Whether the store has been initialized */
	isInitialized = $state(false);
	switchingMode = $state(false);
	/** Per-chat options (MCP overrides, reasoning effort, cwd), composed here. */
	private _preferences = new ConversationPreferences(this);
	/**
	 * Listeners notified with the ids of conversations that were deleted.
	 * Lets dependent stores (e.g. agenticStore) drop per-conversation state
	 * without introducing a circular import back into this store.
	 */
	private conversationDeletionListeners = new Set<(convIds: string[]) => void>();
	/** Counts environment switches, so only the latest one reports how it went. */
	private environmentSwitch = 0;

	/** In-flight init run; shared by concurrent callers, reset on failure to allow retry */
	private initPromise: Promise<void> | null = null;
	/**
	 * Messages loadConversation just read, handed off once so the chat
	 * screen can reuse them for sibling info instead of re-fetching the
	 * whole conversation a second time.
	 */
	private lastLoadedMessages: { convId: string; messages: DatabaseMessage[] } | null = null;
	/**
	 * Memo of the last findMessageIndex() lookup. Streaming calls it once per
	 * chunk for the same message, so a validated cache hit keeps that O(1)
	 * instead of a linear scan of activeMessages on every token.
	 */
	private lastMessageIndex: { id: string; index: number } | null = null;

	/** List of all conversations */
	private localConversations = $state<DatabaseConversation[]>([]);
	/** The sidebar's chats, newest first: the sessions of every environment in the agent UI, the tab's own chats in the chat UI. */
	private listed = $derived(
		agentMode.server
			? environmentSessions.all.toSorted((a, b) => b.lastModified - a.lastModified)
			: this.localConversations
	);
	/** Currently active conversation */
	private localConversation = $state<DatabaseConversation | null>(null);

	/** Messages in the active conversation (filtered by currNode path) */
	private localMessages = $state<DatabaseMessage[]>([]);

	/** The server's sessions, once its socket has listed them; nothing to wait for without an agent. */
	private sessionsReady: Promise<void> = Promise.resolve();

	get activeConversation() {
		return agentMode.server ? serverSessions.active : this.localConversation;
	}

	get activeMessages() {
		return agentMode.server ? serverSessions.messages : this.localMessages;
	}

	get conversations() {
		return this.listed;
	}

	get preferences() {
		return this._preferences;
	}

	set activeConversation(value: DatabaseConversation | null) {
		this.localConversation = value;
	}

	set activeMessages(value: DatabaseMessage[]) {
		this.localMessages = value;
	}

	set conversations(value: DatabaseConversation[]) {
		this.localConversations = value;
	}

	/**
	 * Adds a message to the active messages array
	 */
	addMessageToActive(message: DatabaseMessage): void {
		this.activeMessages.push(message);
	}

	/**
	 * Applies a field update to a conversation row, mirroring it into both the
	 * conversations list and the active conversation when it is the target.
	 * Shared by the rename/pin/preferences flows so no caller can forget to
	 * mirror one side.
	 */
	applyConversationUpdate(id: string, updates: Partial<DatabaseConversation>): void {
		const convIndex = this.localConversations.findIndex((c) => c.id === id);

		if (convIndex !== -1) {
			const target = this.localConversations[convIndex] as unknown as Record<string, unknown>;

			for (const [key, value] of Object.entries(updates)) {
				if (target[key] !== value) target[key] = value;
			}
		}

		if (this.activeConversation?.id === id) {
			// field-wise, not object replacement: effects that track the active
			// conversation identity would otherwise refire on every rename or pin
			const target = this.activeConversation as unknown as Record<string, unknown>;

			for (const [key, value] of Object.entries(updates)) {
				if (target[key] !== value) target[key] = value;
			}
		}
	}

	/**
	 * Derives a conversation title from its first message content and applies
	 * it, honoring the title-generation setting. Shared by every flow that
	 * edits or creates the first user message.
	 */
	async applyTitleFromContent(convId: string, content: string): Promise<void> {
		await this.updateConversationName(
			convId,
			generateConversationTitle(content, Boolean(settingsStore.config.titleGenerationUseFirstLine))
		);
	}

	/**
	 * Deletes multiple conversations in sequence.
	 * Mirrors deleteConversation() per-id; navigates to the new-chat screen only
	 * if the currently-open chat was among the deleted ones.
	 * @param convIds - Conversation IDs to delete
	 */
	async bulkDeleteConversations(convIds: string[]): Promise<boolean> {
		let deleted = true;

		for (const id of convIds) {
			if (environmentSessions.has(id)) deleted = (await this.deleteConversation(id)) && deleted;
		}

		convIds = convIds.filter((id) => !environmentSessions.has(id));

		if (convIds.length === 0) return deleted;

		try {
			const idsToRemove = new SvelteSet(convIds);
			// Collect all descendants recursively so the local cache stays consistent
			// even when deleteWithForks is omitted.
			const queue = [...convIds];

			while (queue.length > 0) {
				const parentId = queue.pop()!;

				for (const c of this.localConversations) {
					if (c.forkedFromConversationId === parentId && !idsToRemove.has(c.id)) {
						idsToRemove.add(c.id);
						queue.push(c.id);
					}
				}
			}

			const activeWasDeleted =
				this.activeConversation !== null && idsToRemove.has(this.activeConversation.id);

			await DatabaseService.bulkDeleteConversations([...idsToRemove]);

			this.localConversations = this.localConversations.filter((c) => !idsToRemove.has(c.id));
			this.notifyConversationsDeleted([...idsToRemove]);

			if (activeWasDeleted) {
				const activeId = this.activeConversation!.id;

				tabsStore.removeTabs([...idsToRemove].filter((id) => id !== activeId));
				this.clearActiveConversation();
				await tabsStore.closeConversation(activeId);
			} else {
				tabsStore.removeTabs([...idsToRemove]);
			}

			toast.success(
				idsToRemove.size === 1
					? 'Conversation deleted'
					: `${idsToRemove.size} conversations deleted`
			);

			return deleted;
		} catch (error) {
			console.error('Failed to bulk delete conversations:', error);
			toast.error('Failed to delete conversations');

			return false;
		}
	}

	/**
	 * Bundles the given conversations into a single zip archive and triggers a
	 * browser download (one JSONL file per conversation).
	 * @param convIds - Conversation IDs to export
	 */
	async bulkExportConversations(convIds: string[]): Promise<void> {
		if (convIds.length === 0) return;

		try {
			const exported = await this.getConversationsForExport(convIds);

			if (exported.length === 0) {
				toast.error('No conversations to export');

				return;
			}

			ConversationTransferService.downloadConversationsArchive(exported);

			toast.success(
				exported.length === 1
					? 'Conversation exported'
					: `${exported.length} conversations exported`
			);
		} catch (error) {
			console.error('Failed to bulk export conversations:', error);
			toast.error('Failed to export conversations');
		}
	}

	/**
	 * Sets the archived state of each conversation, filing them away out of the
	 * sidebar's sections or bringing them back. A chat's pin and group are kept
	 * as they are, so restoring one puts it back where it was.
	 *
	 * @param convIds - Conversation IDs to set
	 * @param archived - True to file them away, false to bring them back
	 */
	async bulkSetConversationsArchived(convIds: string[], archived: boolean): Promise<void> {
		for (const id of convIds) {
			if (environmentSessions.has(id)) await this.setConversationArchived(id, archived);
		}

		convIds = convIds.filter((id) => !environmentSessions.has(id));

		if (convIds.length === 0) return;

		const ids = [
			...new Set(convIds.flatMap((id) => collectForkFamily(this.localConversations, id)))
		];

		try {
			await DatabaseService.bulkSetConversationsArchived(ids, archived);

			for (const id of ids) this.applyConversationUpdate(id, { archived });

			// the toast counts the whole family the write took, not just the clicked chats
			if (ids.length === 1) {
				toast.success(archived ? 'Conversation archived' : 'Conversation restored');

				return;
			}

			toast.success(
				archived ? `Archived ${ids.length} conversations` : `Restored ${ids.length} conversations`
			);
		} catch (error) {
			console.error('Failed to bulk set archived state:', error);
			toast.error(archived ? 'Failed to archive conversations' : 'Failed to restore conversations');
		}
	}

	/**
	 * Toggles the pinned state of each conversation individually. A chat that
	 * becomes pinned is brought back from the archive, as Pinned shows none.
	 * Mixed-pin selections are intentionally not normalised here; the bulk
	 * action UI surfaces them as a disabled mixed-state instead.
	 * @param convIds - Conversation IDs to toggle
	 */
	async bulkToggleConversationPin(convIds: string[]): Promise<void> {
		for (const id of convIds) if (environmentSessions.has(id)) await this.toggleConversationPin(id);

		convIds = convIds.filter((id) => !environmentSessions.has(id));

		if (convIds.length === 0) return;

		try {
			const updates = await DatabaseService.bulkToggleConversationPins(convIds);

			for (const [convId, newPinned] of updates) {
				// a pinned chat shows under Pinned, which files no archived chat away
				this.applyConversationUpdate(
					convId,
					newPinned ? { archived: false, pinned: true } : { pinned: false }
				);
			}

			toast.success(
				convIds.length === 1
					? 'Conversation pin toggled'
					: `Updated pin state for ${convIds.length} conversations`
			);
		} catch (error) {
			console.error('Failed to bulk toggle pin:', error);
			toast.error('Failed to update pin state');
		}
	}

	/**
	 * Clears the active conversation and messages.
	 */
	clearActiveConversation(): void {
		if (agentMode.server || serverSessions.active) {
			serverSessions.clear();
		}

		this.activeConversation = null;
		this.activeMessages = [];
		// reload defaults so new chats inherit persisted state
		this.preferences.resetPending();
	}

	/** One-shot handoff of the messages the last loadConversation read. */
	consumeLastLoadedMessages(convId: string): DatabaseMessage[] | null {
		if (this.lastLoadedMessages?.convId !== convId) return null;

		const messages = this.lastLoadedMessages.messages;

		this.lastLoadedMessages = null;

		return messages;
	}

	/**
	 * Creates a new conversation and navigates to it
	 * @param name - Optional name for the conversation
	 * @param draft - Optional input draft to carry over to the new conversation
	 * @returns The ID of the created conversation
	 */
	async createConversation(
		name?: string,
		draft?: { message: string; files: ChatUploadedFile[] },
		config?: { model: string; system: string }
	): Promise<string> {
		const conversationName = name || `Chat ${new Date().toLocaleString()}`;

		if (agentMode.server) {
			const id = await serverSessions.create(
				conversationName,
				config?.model ?? '',
				config?.system ?? '',
				{
					cwd: this.preferences.pendingCwd ?? undefined,
					// a session carries its group's name
					group: groupsStore.get(this.preferences.pendingGroupId ?? '')?.name,
					permissionMode: permissionsStore.mode,
					reasoningEffort: this.preferences.pendingReasoningEffort,
					// the Worktree switch on: the session's tools work in a worktree of the folder
					worktree:
						!!this.preferences.pendingCwd &&
						settingsStore.config[SETTINGS_KEYS.AGENTIC_USE_WORKTREE_FOR_CWD] === true
				}
			);

			this.preferences.pendingCwd = null;
			this.preferences.pendingGroupId = null;
			serverSessions.setToolPolicy(id, this.preferences.getToolPolicySnapshot());

			if (draft) draftMessagesStore.saveDraftMessage(id, draft.message, draft.files);

			await goto(RouterService.chat(id));

			return id;
		}

		// The tool policy is seeded from the current defaults: edits made inside
		// the conversation afterwards live on its row and do not flow back into
		// the defaults. Working directory picked on the new-chat screen gets
		// threaded in here too, then cleared so it doesn't bleed onto subsequent
		// new chats.
		const { pendingGroupId } = this.preferences;
		const conversation = await DatabaseService.createConversation(conversationName, {
			cwd: this.preferences.pendingCwd ?? undefined,
			groupId: pendingGroupId ? await groupsStore.localIdOf(pendingGroupId) : undefined,
			reasoningEffort: this.preferences.pendingReasoningEffort,
			...this.preferences.getToolPolicySnapshot()
		});

		this.preferences.pendingCwd = null;
		this.preferences.pendingGroupId = null;

		this.localConversations = [conversation, ...this.localConversations];
		this.activeConversation = conversation;
		this.activeMessages = [];

		if (draft) {
			draftMessagesStore.saveDraftMessage(conversation.id, draft.message, draft.files);
		}

		await goto(RouterService.chat(conversation.id));

		// the draft moved to the new conversation, so drop the copy saved for the new-chat screen
		if (draft) {
			draftMessagesStore.clearDraftMessage(undefined);
		}

		return conversation.id;
	}

	/**
	 * Creates a visible nested sub-session under an existing server session and navigates to it.
	 */
	async createSubsession(
		parentId: string,
		options: { title?: string } = {}
	): Promise<string | null> {
		const sessionClient = environmentSessions.client(parentId);

		if (!sessionClient) {
			toast.error('Sub-sessions are only supported for server agent sessions');

			return null;
		}

		try {
			const meta = await sessionClient.request<SessionMetadata>(SessionMethod.CREATE, {
				announce_start: true,
				kind: 'subsession',
				parent_id: parentId,
				title: options.title ?? 'New sub-session'
			});

			if (sessionClient === serverSessions.client) {
				serverSessions.update(meta);
			}

			await goto(RouterService.chat(meta.id));

			return meta.id;
		} catch (error) {
			toast.error(errorText(error));

			return null;
		}
	}

	/**
	 * Deletes all conversations and their messages
	 */
	async deleteAll(): Promise<void> {
		// the sessions of the environment the chats are on: other environments keep theirs
		if (agentMode.server) {
			const environment = agentServers.nameOf(serverSessions.environment);

			if (await this.bulkDeleteConversations(serverSessions.conversations.map((c) => c.id)))
				toast.success(`All sessions on ${environment} deleted`);

			return;
		}

		try {
			const allConversations = await DatabaseService.getAllConversations();
			const allIds = allConversations.map((c) => c.id);

			await DatabaseService.bulkDeleteConversations(allIds);

			this.clearActiveConversation();
			this.localConversations = [];
			tabsStore.clear();
			this.notifyConversationsDeleted(allIds);

			toast.success('All conversations deleted');

			await goto(resolve(ROUTES.START));
		} catch (error) {
			console.error('Failed to delete all conversations:', error);
			toast.error('Failed to delete conversations');
		}
	}

	/**
	 * Deletes a conversation and all its messages
	 * @param convId - The conversation ID to delete
	 */
	async deleteConversation(
		convId: string,
		options?: { deleteWithForks?: boolean }
	): Promise<boolean> {
		const sessionClient = environmentSessions.client(convId);

		if (sessionClient) {
			try {
				const active = this.activeConversation?.id === convId;
				const deleted = await sessionClient.request<{
					worktree?: { path: string; state: WorktreeRemoval };
				} | null>(SessionMethod.DELETE, { session: convId });

				// a worktree with changes stays in place, and a toast says where
				if (deleted?.worktree?.state === WorktreeRemoval.KEPT) {
					toast.warning(WORKTREE_KEPT_MESSAGE(deleted.worktree.path));
				}

				if (active) await this.openNewChat();

				return true;
			} catch (error) {
				toast.error(errorText(error));

				return false;
			}
		}

		try {
			await DatabaseService.deleteConversation(convId, options);

			if (options?.deleteWithForks) {
				// Collect all descendants recursively
				const idsToRemove = new SvelteSet([convId]);
				const queue = [convId];

				while (queue.length > 0) {
					const parentId = queue.pop()!;

					for (const c of this.localConversations) {
						if (c.forkedFromConversationId === parentId && !idsToRemove.has(c.id)) {
							idsToRemove.add(c.id);
							queue.push(c.id);
						}
					}
				}
				this.localConversations = this.localConversations.filter((c) => !idsToRemove.has(c.id));

				if (this.activeConversation && idsToRemove.has(this.activeConversation.id)) {
					const activeId = this.activeConversation.id;

					tabsStore.removeTabs([...idsToRemove].filter((id) => id !== activeId));
					this.clearActiveConversation();
					await tabsStore.closeConversation(activeId);
				} else {
					tabsStore.removeTabs([...idsToRemove]);
				}

				this.notifyConversationsDeleted([...idsToRemove]);
			} else {
				// Reparent direct children to deleted conv's parent (or promote to top-level)
				const deletedConv = this.localConversations.find((c) => c.id === convId);
				const newParent = deletedConv?.forkedFromConversationId;

				this.localConversations = this.localConversations
					.filter((c) => c.id !== convId)
					.map((c) =>
						c.forkedFromConversationId === convId
							? { ...c, forkedFromConversationId: newParent }
							: c
					);

				if (this.activeConversation?.id === convId) {
					this.clearActiveConversation();
					await tabsStore.closeConversation(convId);
				} else {
					tabsStore.removeTabs([convId]);
				}

				this.notifyConversationsDeleted([convId]);
			}

			return true;
		} catch (error) {
			console.error('Failed to delete conversation:', error);

			return false;
		}
	}

	/**
	 * Detaches a nested sub-session from its parent so it becomes a top-level session in the sidebar.
	 */
	async detachSubsession(sessionId: string): Promise<boolean> {
		const sessionClient = environmentSessions.client(sessionId);

		if (!sessionClient) return false;

		try {
			await this.updateSession(sessionClient, sessionId, {
				kind: 'session',
				parent_id: ''
			});

			return true;
		} catch (error) {
			toast.error(errorText(error));

			return false;
		}
	}

	/**
	 * Downloads a single conversation as a JSONL file, serializing the full message tree.
	 * @param convId - The conversation ID to download
	 */
	async downloadConversation(convId: string): Promise<void> {
		const [exportedConversation] = await this.getConversationsForExport([convId]);

		if (!exportedConversation) return;

		ConversationTransferService.downloadConversationFile(exportedConversation);
	}

	/**
	 * Finds the index of a message in active messages.
	 *
	 * The last lookup is memoized and reused when it still validates against
	 * the current array (same id at the same position), which covers the
	 * streaming hot path where the same message is looked up on every chunk
	 * while the array itself only mutates by field. Any structural change
	 * (splice, reassignment, reordering) fails validation and falls back to a
	 * full scan.
	 */
	findMessageIndex(messageId: string): number {
		const last = this.lastMessageIndex;
		const messages = this.activeMessages;

		if (
			last &&
			last.id === messageId &&
			last.index >= 0 &&
			last.index < messages.length &&
			messages[last.index]?.id === messageId
		) {
			return last.index;
		}

		const index = messages.findIndex((m) => m.id === messageId);

		this.lastMessageIndex = { id: messageId, index };

		return index;
	}

	/**
	 * Forks a conversation at a specific message, creating a new conversation
	 * containing messages from root up to the target message, then navigates to it.
	 *
	 * @param messageId - The message ID to fork at
	 * @param options - Fork options (name and whether to include attachments)
	 * @returns The new conversation ID, or null if fork failed
	 */
	async forkConversation(
		messageId: string,
		options: { name: string; includeAttachments: boolean }
	): Promise<string | null> {
		if (!this.activeConversation) return null;

		if (agentMode.server) {
			const source = this.activeConversation;

			try {
				const meta = await serverSessions.client.request<SessionMetadata>(SessionMethod.FORK, {
					head: messageId,
					include_attachments: options.includeAttachments,
					session: source.id,
					title: options.name
				});

				serverSessions.update(meta);
				serverSessions.setToolPolicy(meta.id, {
					disabledToolCategories: source.disabledToolCategories,
					disabledTools: source.disabledTools
				});
				await goto(RouterService.chat(meta.id));
				toast.success('Session forked');

				return meta.id;
			} catch (error) {
				toast.error(errorText(error));

				return null;
			}
		}

		try {
			const newConv = await DatabaseService.forkConversation(
				this.activeConversation.id,
				messageId,
				options
			);

			this.localConversations = [newConv, ...this.localConversations];

			await goto(RouterService.chat(newConv.id));

			toast.success('Conversation forked');

			return newConv.id;
		} catch (error) {
			console.error('Failed to fork conversation:', error);
			toast.error('Failed to fork conversation');

			return null;
		}
	}

	/**
	 * Gets all messages for a specific conversation
	 * @param convId - The conversation ID
	 * @returns Array of messages
	 */
	async getConversationMessages(convId: string): Promise<DatabaseMessage[]> {
		if (serverSessions.has(convId)) return serverSessions.history(convId);

		return await DatabaseService.getConversationMessages(convId);
	}

	/**
	 * Gets conversations and their messages from the database for export.
	 * @param convIds - Conversation IDs
	 * @returns List of conversations with messages, ordered by the input IDs
	 */
	async getConversationsForExport(convIds: string[]): Promise<ExportedConversation[]> {
		// a session's messages are on its server; the database has the tab's own chats
		const [fetched, groups, sessions] = await Promise.all([
			DatabaseService.getConversationsWithMessages(
				convIds.filter((id) => !environmentSessions.has(id))
			),
			DatabaseService.getAllGroups(),
			// an environment that does not answer leaves its sessions out, not the whole export
			Promise.allSettled(
				convIds
					.filter((id) => environmentSessions.has(id))
					.map((id) => environmentSessions.exported(id))
			)
		]);
		const failed = sessions.filter((result) => result.status === 'rejected').length;

		if (failed > 0) {
			toast.warning(
				`${failed} session${failed === 1 ? '' : 's'} left out: ${failed === 1 ? 'its' : 'their'} environment did not answer`
			);
		}

		const groupsById = new Map(groups.map((group) => [group.id, group]));
		const sessionsById = new Map(
			sessions.flatMap((result): [string, ExportedConversation][] =>
				result.status === 'fulfilled' && result.value ? [[result.value.conv.id, result.value]] : []
			)
		);

		return convIds
			.map((id) => fetched.get(id) ?? sessionsById.get(id))
			.filter((entry): entry is ExportedConversation => entry !== undefined)
			.map((entry) => {
				const group = entry.conv.groupId ? groupsById.get(entry.conv.groupId) : undefined;

				return group ? { ...entry, group: { id: group.id, name: group.name } } : entry;
			});
	}

	/**
	 * Imports conversations from provided data (without file picker)
	 * @param data - Array of conversation data with messages
	 * @returns The conversations written to the database and the ones skipped
	 */
	async importConversationsData(
		data: ExportedConversations
	): Promise<{ imported: DatabaseConversation[]; skipped: DatabaseConversation[] }> {
		const items = Array.isArray(data) ? data : [data];

		if (agentMode.server) return this.importSessions(items);

		const result = await DatabaseService.importConversations(items);

		await this.loadConversations();

		return result;
	}

	/**
	 * Initialize the store by loading conversations from database.
	 * Safe to call multiple times: concurrent callers share a single run,
	 * and a failed run can be retried by calling again.
	 */
	initialize(): Promise<void> {
		if (!browser) return Promise.resolve();

		if (this.initPromise) return this.initPromise;

		this.initPromise = (async () => {
			try {
				await this.loadConversations();
				this.isInitialized = true;
			} catch (error) {
				console.error('Failed to initialize conversations:', error);
				this.initPromise = null;
			}
		})();

		return this.initPromise;
	}

	/**
	 * Loads a specific conversation and its messages
	 * @param convId - The conversation ID to load
	 * @returns True if conversation was loaded successfully
	 */
	async loadConversation(convId: string): Promise<boolean> {
		try {
			// the agent UI opens sessions only, the chat UI the tab's own chats only
			if (agentMode.server) {
				// maybe asked for before the list was in
				if (!environmentSessions.find(convId)) await this.sessionsReady;

				const session = environmentSessions.find(convId);

				return session ? await this.openSession(session) : false;
			}

			const conversation = await DatabaseService.getConversation(convId);

			if (!conversation) return false;

			// Drop any cwd the user drafted on the empty new-chat screen -
			// it doesn't belong to this conversation.
			this.preferences.pendingCwd = null;

			const allMessages = await DatabaseService.getConversationMessages(convId);

			// set conversation and messages in one sync block so effects never see
			// the new conversation with the previous conversation's messages
			this.lastLoadedMessages = { convId, messages: allMessages };

			this.activeConversation = conversation;
			this.activeMessages = conversation.currNode
				? (filterByLeafNodeId(allMessages, conversation.currNode, false) as DatabaseMessage[])
				: allMessages;

			return true;
		} catch (error) {
			console.error('Failed to load conversation:', error);

			return false;
		}
	}

	/**
	 * Loads all conversations from the database
	 */
	async loadConversations(): Promise<void> {
		const sessions = agentMode.server ? serverSessions.client.connect() : Promise.resolve();

		this.sessionsReady = sessions.catch(() => {});

		if (agentMode.server) await sessions;
		else this.localConversations = await DatabaseService.getAllConversations();
	}

	/**
	 * Navigates to a specific sibling branch by updating currNode and refreshing messages.
	 * @param siblingId - The sibling message ID to navigate to
	 */
	async navigateToSibling(siblingId: string): Promise<void> {
		if (!this.activeConversation) return;

		if (agentMode.server) {
			const session = this.activeConversation.id;
			const head = findLeafNode(serverSessions.history(session), siblingId);

			await serverSessions.client.request(SessionMethod.UPDATE, { head, session });

			return;
		}

		const allMessages = await DatabaseService.getConversationMessages(this.activeConversation.id);
		const rootMessage = allMessages.find((m) => m.type === 'root' && m.parent === null);
		const currentFirstUserMessage = this.activeMessages.find(
			(m) => m.role === MessageRole.USER && m.parent === rootMessage?.id
		);
		const currentLeafNodeId = findLeafNode(allMessages, siblingId);

		await DatabaseService.updateCurrentNode(this.activeConversation.id, currentLeafNodeId);
		this.activeConversation.currNode = currentLeafNodeId;
		await this.refreshActiveMessages();

		if (rootMessage && this.activeMessages.length > 0) {
			const newFirstUserMessage = this.activeMessages.find(
				(m) => m.role === MessageRole.USER && m.parent === rootMessage.id
			);

			if (
				newFirstUserMessage &&
				newFirstUserMessage.content.trim() &&
				(!currentFirstUserMessage ||
					newFirstUserMessage.id !== currentFirstUserMessage.id ||
					newFirstUserMessage.content.trim() !== currentFirstUserMessage.content.trim())
			) {
				await this.applyTitleFromContent(this.activeConversation.id, newFirstUserMessage.content);
			}
		}
	}

	/**
	 * Registers a listener invoked with the ids of deleted conversations.
	 * Returns an unsubscribe function.
	 */
	onConversationsDeleted(listener: (convIds: string[]) => void): () => void {
		this.conversationDeletionListeners.add(listener);

		return () => this.conversationDeletionListeners.delete(listener);
	}

	/**
	 * Start a fresh chat by navigating to the bare `#/` new-chat screen.
	 *
	 * @param options.groupId - Group for the first message in the new chat
	 * @param options.inNewTab - With Conversation tabs on, open it in a tab of
	 *   its own, like the tab bar's "+", so the open chat keeps its tab
	 */
	async openNewChat({
		groupId = null,
		inNewTab = false
	}: { groupId?: string | null; inNewTab?: boolean } = {}): Promise<void> {
		if (inNewTab && settingsStore.config.conversationTabs)
			await tabsStore.openInNewTab(NEW_CHAT_TAB_ID);

		this.clearActiveConversation();
		this.preferences.pendingGroupId = groupId;
		await goto(resolve(ROUTES.START));
	}

	/**
	 * Keeps a conversation where it was dropped in its section; only its own order is written.
	 *
	 * @param convId - The dropped conversation
	 * @param items - The section's chats, in the order shown
	 * @param aboveId - The chat it was dropped under, null for the top of the section
	 */
	async placeConversation(
		convId: string,
		items: ConversationTreeItem[],
		aboveId: string | null
	): Promise<void> {
		const parent = items.find(({ conversation }) => conversation.id === convId)?.conversation
			.parentSessionId;
		const siblings = items
			.filter(
				({ conversation, depth }) =>
					conversation.id !== convId &&
					(parent ? conversation.parentSessionId === parent : depth === 0)
			)
			.map(({ conversation }) => conversation);
		const index = siblings.findIndex((conversation) => conversation.id === aboveId);

		if (aboveId && index === -1) return;

		const order = conversationOrderBetween(siblings[index], siblings[index + 1]);

		if (order === null) return;

		const sessionClient = environmentSessions.client(convId);

		if (sessionClient) {
			await this.updateSession(sessionClient, convId, { order });

			return;
		}

		try {
			await DatabaseService.updateConversation(convId, { order });
			this.applyConversationUpdate(convId, { order });
		} catch (error) {
			console.error('Failed to reorder conversation:', error);
		}
	}

	/**
	 * Promotes a hidden subagent sub-session into a visible nested sub-session or a top-level session,
	 * then navigates into it so the user can continue chatting directly.
	 */
	async promoteSubagent(
		subSessionId: string,
		mode: 'subsession' | 'session' = 'subsession'
	): Promise<boolean> {
		if (!agentMode.server) return false;

		try {
			const meta = await serverSessions.client.request<SessionMetadata>(SessionMethod.UPDATE, {
				hidden: false,
				kind: mode,
				...(mode === 'session' ? { parent_id: '' } : {}),
				session: subSessionId
			});

			serverSessions.update(meta);
			await goto(RouterService.chat(meta.id));

			return true;
		} catch (error) {
			toast.error(errorText(error));

			return false;
		}
	}

	/**
	 * Refreshes active messages based on currNode after branch navigation.
	 */
	async refreshActiveMessages(): Promise<void> {
		if (!this.activeConversation) return;

		if (agentMode.server) return;

		const allMessages = await DatabaseService.getConversationMessages(this.activeConversation.id);

		if (allMessages.length === 0) {
			this.activeMessages = [];

			return;
		}

		const leafNodeId =
			this.activeConversation.currNode ||
			allMessages.reduce((latest, msg) => (msg.timestamp > latest.timestamp ? msg : latest)).id;
		const currentPath = filterByLeafNodeId(allMessages, leafNodeId, false) as DatabaseMessage[];

		this.activeMessages = currentPath;
	}

	/**
	 * Removes a message from active messages by index
	 */
	removeMessageAtIndex(index: number): DatabaseMessage | undefined {
		if (index !== -1) {
			return this.activeMessages.splice(index, 1)[0];
		}

		return undefined;
	}

	async runSuggestedTask(
		session: string,
		title: string,
		prompt: string,
		child: boolean,
		resultId?: string
	) {
		const parent = serverSessions.active;

		if (!agentMode.server || parent?.id !== session)
			throw new Error('Open the original session to run this task.');

		const client = serverSessions.client;
		const environment = serverSessions.environment;
		const tools = this.preferences.enabledServerAgentTools();

		let target = session;

		if (child) {
			const meta = await client.request<SessionMetadata>(SessionMethod.CREATE, {
				kind: 'subsession',
				parent_id: session,
				parent_message_id: resultId,
				title
			});

			if (environment !== serverSessions.environment)
				throw new Error('The environment changed. Check the original session before retrying.');

			serverSessions.update(meta);
			serverSessions.setToolPolicy(meta.id, {
				disabledToolCategories: parent.disabledToolCategories,
				disabledTools: parent.disabledTools
			});
			target = meta.id;
		}

		try {
			await client.request(SessionMethod.SEND, {
				content: prompt,
				delivery: 'queue',
				session: target,
				tools
			});
		} catch (error) {
			if (!child) throw error;

			draftMessagesStore.saveDraftMessage(target, prompt, []);
			toast.error(
				'The sub-session was created, but the task could not be sent. Check the draft before retrying.'
			);
		}
	}

	/** Moves the chats' agent to an added server, or back to the app's own with null; only the sessions change hands. */
	async selectServer(base: string | null) {
		if (this.switchingMode) return;

		this.switchingMode = true;
		try {
			await this.openNewChat();
			await this.switchEnvironment(base ?? LOCAL_ENVIRONMENT);
		} catch (error) {
			toast.error(errorText(error));
		} finally {
			this.switchingMode = false;
		}
	}

	async setAutoCompact(enabled: boolean) {
		const id = this.activeConversation?.id;

		if (!id) return;

		try {
			if (agentMode.server) {
				await serverSessions.client.request(SessionMethod.UPDATE, {
					auto_compact: enabled,
					session: id
				});
			} else {
				await DatabaseService.updateConversation(id, { autoCompact: enabled });
				this.applyConversationUpdate(id, { autoCompact: enabled });
			}
		} catch (error) {
			toast.error(String(error));
		}
	}

	/**
	 * Files a conversation away out of the sidebar's sections, or brings it back, with its
	 * whole fork family so a family never splits across the archive. Archiving keeps the
	 * chats' pin and group, so restoring puts them back where they were; a chat's menu, or
	 * writing in it again, is what restores it.
	 *
	 * @param convId - The conversation to file away or bring back
	 * @param archived - True to archive, false to restore
	 */
	async setConversationArchived(convId: string, archived: boolean): Promise<void> {
		const sessionClient = environmentSessions.client(convId);

		if (sessionClient) {
			await this.updateSession(sessionClient, convId, { archived });

			return;
		}

		const ids = collectForkFamily(this.localConversations, convId);

		try {
			await DatabaseService.bulkSetConversationsArchived(ids, archived);

			for (const id of ids) this.applyConversationUpdate(id, { archived });
		} catch (error) {
			console.error('Failed to archive conversation:', error);
		}
	}

	/**
	 * Moves a conversation with its whole fork family into a group, or out of one
	 * when `groupId` is null: a family never splits across sections. A pinned chat
	 * that joins a group leaves Pinned, since group sections do not show pinned chats,
	 * and an archived one comes back, since they do not show archived chats either.
	 *
	 * @param convId - Conversation to move
	 * @param groupId - Target group, null to take the conversations out of their group
	 */
	async setConversationGroup(convId: string, groupId: string | null): Promise<void> {
		const sessionClient = environmentSessions.client(convId);

		if (sessionClient) {
			const group = groupId ? groupsStore.get(groupId)?.name : '';

			if (group === undefined) return;

			// a session carries its group's name; it leaves Pinned and the archive, as below
			await this.updateSession(sessionClient, convId, {
				group,
				...(groupId ? { archived: false, pinned: false } : {})
			});

			return;
		}

		// a group only the server's sessions carry becomes one of the tab's own, of the same name; an unknown id is kept, so the chat never drops out of its group
		if (groupId) groupId = (await groupsStore.localIdOf(groupId)) ?? groupId;

		const ids = new Set(collectForkFamily(this.localConversations, convId));

		try {
			await DatabaseService.setConversationsGroup([...ids], groupId);

			for (const conversation of this.localConversations) {
				if (!ids.has(conversation.id)) continue;

				this.applyConversationUpdate(conversation.id, {
					groupId: groupId ?? undefined,
					...(groupId && conversation.pinned ? { pinned: false } : {}),
					...(groupId && conversation.archived ? { archived: false } : {})
				});
			}
		} catch (error) {
			console.error('Failed to move conversation to group:', error);
		}
	}

	/**
	 * Saves the summary the agent wrote with update_session, shown under the chat's title in the sidebar.
	 *
	 * @param convId - The conversation to describe
	 * @param summary - The summary, empty to clear it
	 */
	async setSessionSummary(convId: string, summary: string): Promise<void> {
		const sessionClient = environmentSessions.client(convId);

		if (sessionClient) {
			await this.updateSession(sessionClient, convId, { summary });

			return;
		}

		const updates = { summary: summary || undefined };

		await DatabaseService.updateConversation(convId, updates);
		this.applyConversationUpdate(convId, updates);
	}

	/**
	 * Removes messages from active messages starting at an index
	 */
	sliceActiveMessages(startIndex: number): void {
		this.activeMessages = this.activeMessages.slice(0, startIndex);
	}

	/**
	 * Toggles the pinned status of a conversation. Pinning one that is archived
	 * brings it back, since the Pinned section is where a pinned chat shows.
	 *
	 * @param convId - The conversation ID to toggle
	 * @returns The new pinned status
	 */
	async toggleConversationPin(convId: string): Promise<boolean> {
		const session = environmentSessions.find(convId);
		const sessionClient = environmentSessions.client(convId);

		if (session && sessionClient) {
			const pinned = !session.pinned;
			const changed = await this.updateSession(sessionClient, convId, {
				pinned,
				...(pinned ? { archived: false } : {})
			});

			return changed ? pinned : !pinned;
		}

		try {
			const newPinnedState = await DatabaseService.toggleConversationPin(convId);

			if (newPinnedState && this.localConversations.find((c) => c.id === convId)?.archived)
				await this.setConversationArchived(convId, false);

			this.applyConversationUpdate(convId, { pinned: newPinnedState });

			return newPinnedState;
		} catch (error) {
			console.error('Failed to toggle conversation pin:', error);

			return false;
		}
	}

	/**
	 * Updates the name of a conversation.
	 * @param convId - The conversation ID to update
	 * @param name - The new name for the conversation
	 */
	async updateConversationName(convId: string, name: string): Promise<void> {
		const sessionClient = environmentSessions.client(convId);

		if (sessionClient) {
			await this.updateSession(sessionClient, convId, { title: name });

			return;
		}

		try {
			await DatabaseService.updateConversation(convId, { name });

			this.applyConversationUpdate(convId, { name });
		} catch (error) {
			console.error('Failed to update conversation name:', error);
		}
	}

	/**
	 * Marks a conversation as recently active: stamps lastModified (persisted)
	 * and moves it to the top of the list. Only message-activity flows call
	 * this; metadata updates (rename, pin, settings) do not.
	 *
	 * @param convId - Conversation that produced the activity, defaults to the active one
	 */
	updateConversationTimestamp(convId?: string): void {
		const targetId = convId ?? this.activeConversation?.id;

		if (!targetId || environmentSessions.has(targetId)) return;

		const now = Date.now();
		const chatIndex = this.localConversations.findIndex((c) => c.id === targetId);

		if (chatIndex !== -1) {
			this.localConversations[chatIndex].lastModified = now;
			const updatedConv = this.localConversations.splice(chatIndex, 1)[0];

			this.localConversations = [updatedConv, ...this.localConversations];
		}

		if (this.activeConversation?.id === targetId) {
			this.activeConversation.lastModified = now;
		}

		DatabaseService.updateConversation(targetId, { lastModified: now }).catch((error) =>
			console.error('Failed to update conversation timestamp:', error)
		);
	}

	/**
	 * Updates the current node of the active conversation
	 * @param nodeId - The new current node ID
	 */
	async updateCurrentNode(nodeId: string): Promise<void> {
		if (agentMode.server) return;

		const conversationId = this.activeConversation?.id;

		if (!conversationId) return;

		await DatabaseService.updateCurrentNode(conversationId, nodeId);

		// the active conversation can change or close during the write
		if (this.activeConversation?.id === conversationId) this.activeConversation.currNode = nodeId;
	}

	/**
	 * Updates a message at a specific index in active messages
	 */
	updateMessageAtIndex(index: number, updates: Partial<DatabaseMessage>): void {
		const message = index === -1 ? undefined : this.activeMessages[index];

		if (!message) return;

		// Assign field by field rather than replacing the object. Replacing it
		// changes the array slot, which invalidates every consumer that merely
		// walks the list - notably ChatMessages.displayMessages, which rebuilds
		// entries for every message in the conversation. Deep $state proxies make
		// per-field writes fine-grained, so only readers of the changed field wake.
		const target = message as unknown as Record<string, unknown>;

		for (const [key, value] of Object.entries(updates)) {
			// an object is written as is: the stored one is a $state proxy, never `===` to the raw value
			if ((typeof value === 'object' && value !== null) || target[key] !== value) {
				target[key] = value;
			}
		}
	}

	/** One chat at a time, so a chat too big for the socket does not stop the rest; a single chat that fails throws. */
	private async importSessions(
		items: ExportedConversation[]
	): Promise<{ imported: DatabaseConversation[]; skipped: DatabaseConversation[] }> {
		const imported: DatabaseConversation[] = [];
		const skipped: DatabaseConversation[] = [];
		const model = modelsStore.selectedModelName ?? '';

		let failed = 0;

		for (const item of items) {
			if (environmentSessions.has(item.conv.id)) {
				skipped.push(item.conv);

				continue;
			}

			try {
				imported.push(await serverSessions.imported(item, model));
			} catch (error) {
				if (items.length === 1) throw error;

				console.error('Failed to import a conversation as a session:', error);
				failed++;
			}
		}

		if (failed > 0)
			toast.error(`Failed to import ${failed} conversation${failed === 1 ? '' : 's'}`);

		return { imported, skipped };
	}

	private notifyConversationsDeleted(convIds: string[]): void {
		if (convIds.length === 0) return;

		for (const listener of this.conversationDeletionListeners) {
			listener(convIds);
		}
	}

	/** Moves the agent UI to the session's environment; a session whose environment has not answered opens as last shown. */
	private openSession(session: DatabaseConversation): Promise<boolean> {
		const base = session.environment ?? LOCAL_ENVIRONMENT;

		// the session shows as last seen while its environment connects
		if (base !== serverSessions.environment) void this.switchEnvironment(base).catch(() => {});

		return serverSessions.connected
			? serverSessions.select(session.id)
			: serverSessions.selectKept(session);
	}

	/** A switch overtaken by a later one ends quietly: the later one closed its socket and settles the tools. */
	private async switchEnvironment(base: string): Promise<void> {
		const generation = ++this.environmentSwitch;

		serverSessions.reset();
		modelsStore.clearSelection();
		agentServers.activate(base || null);

		if (!base) void modelsStore.fetch().catch(() => {});

		try {
			if (agentMode.available) await serverSessions.client.connect();
		} catch (error) {
			if (generation === this.environmentSwitch) throw error;
		} finally {
			// no server took over: the tools kept from the last one are nobody's
			if (generation === this.environmentSwitch && !serverSessions.connected)
				serverSessions.tools = [];
		}
	}

	/**
	 *
	 *
	 * Import & Export
	 *
	 *
	 */

	/** Changes a session on the server it lives in. False, with a toast, when the server refuses. */
	private async updateSession(
		client: ServerAgent,
		convId: string,
		changes: Record<string, unknown>
	): Promise<boolean> {
		try {
			await client.request(SessionMethod.UPDATE, { ...changes, session: convId });

			return true;
		} catch (error) {
			toast.error(errorText(error));

			return false;
		}
	}
}

export const conversationsStore = new ConversationsStore();
