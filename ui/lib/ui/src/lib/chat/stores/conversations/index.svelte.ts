/**
 * conversationsStore - Conversation lifecycle, persistence and navigation
 *
 * Owns conversation CRUD, message tree navigation, import/export and title
 * management, persisted through DatabaseService. Per-chat options (MCP
 * overrides, reasoning effort, cwd) live in ConversationPreferences,
 * composed as {@link ConversationsStore.preferences}.
 */
import {
	NEW_CHAT_TAB_ID,
	ROUTES,
	SETTINGS_KEYS,
	WORKTREE_KEPT_MESSAGE
} from '#lib/chat/constants/index.ts';
import { MessageRole, WorktreeRemoval } from '#lib/chat/enums/index.ts';
import { ConversationTransferService } from '#lib/chat/services/conversation-transfer.service.ts';
import { DatabaseService } from '#lib/chat/services/database.service.ts';
import { MigrationService } from '#lib/chat/services/migration.service.ts';
import { RouterService } from '#lib/chat/services/router.service.ts';
import { WorktreeService } from '#lib/chat/services/worktree.service.ts';
import { agentMode } from '#lib/chat/stores/agent-mode.svelte.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { draftMessagesStore } from '#lib/chat/stores/chat/drafts.svelte.ts';
import {
	ConversationPreferences,
	type ConversationsPreferencesHost
} from '#lib/chat/stores/conversations/preferences.svelte.ts';
import { harnessSessionsStore } from '#lib/chat/stores/harness-sessions.svelte.ts';
import { settingsStore } from '#lib/chat/stores/settings/index.svelte.ts';
import { tabsStore } from '#lib/chat/stores/tabs.svelte.ts';
import {
	collectForkFamily,
	filterByLeafNodeId,
	findLeafNode,
	generateConversationTitle,
	isAgentSession,
	worktreesOf
} from '#lib/chat/utils/index.ts';
import { goto } from '#lib/chat/utils/navigation.ts';
import { browser } from '$app/env';
import { resolve } from '$app/paths';
import { SvelteSet } from 'svelte/reactivity';
import { toast } from 'svelte-sonner';

class ConversationsStore implements ConversationsPreferencesHost {
	/** Currently active conversation */
	activeConversation = $state<DatabaseSession | null>(null);

	/** Messages in the active conversation (filtered by currNode path) */
	activeMessages = $state<DatabaseMessage[]>([]);

	/** List of all conversations */
	conversations = $state<DatabaseSession[]>([]);

	/** Whether the store has been initialized */
	isInitialized = $state(false);

	/** Per-chat options (MCP overrides, reasoning effort, cwd), composed here. */
	private _preferences = new ConversationPreferences(this);

	/**
	 * Listeners notified with the ids of conversations that were deleted.
	 * Lets dependent stores (e.g. agenticStore) drop per-conversation state
	 * without introducing a circular import back into this store.
	 */
	private conversationDeletionListeners = new Set<(convIds: string[]) => void>();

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

	get preferences() {
		return this._preferences;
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
	applyConversationUpdate(id: string, updates: Partial<DatabaseSession>): void {
		const convIndex = this.conversations.findIndex((c) => c.id === id);

		if (convIndex !== -1) {
			const target = this.conversations[convIndex] as unknown as Record<string, unknown>;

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
	 * Puts the active conversation into a group, or out of one with null.
	 * With no active conversation the pick is buffered and the next created
	 * chat joins that group.
	 *
	 * @param groupId - Target group, null to leave the current one
	 */
	async assignActiveConversationGroup(groupId: string | null): Promise<void> {
		const active = this.activeConversation;

		if (active) {
			await this.setConversationGroup(active.id, groupId);
		} else {
			this.preferences.pendingGroupId = groupId;
		}
	}

	/**
	 * Deletes multiple conversations in sequence.
	 * Mirrors deleteConversation() per-id; navigates to the new-chat screen only
	 * if the currently-open chat was among the deleted ones.
	 * @param convIds - Conversation IDs to delete
	 */
	async bulkDeleteConversations(convIds: string[]): Promise<void> {
		if (convIds.length === 0) return;

		try {
			const idsToRemove = new SvelteSet(convIds);
			// Collect all descendants recursively so the local cache stays consistent
			// even when deleteWithForks is omitted.
			const queue = [...convIds];

			while (queue.length > 0) {
				const parentId = queue.pop()!;

				for (const c of this.conversations) {
					if (c.forkedFromConversationId === parentId && !idsToRemove.has(c.id)) {
						idsToRemove.add(c.id);
						queue.push(c.id);
					}
				}
			}

			const activeWasDeleted =
				this.activeConversation !== null && idsToRemove.has(this.activeConversation.id);

			await DatabaseService.bulkDeleteSessions([...idsToRemove]);
			this.removeWorktreesOf(idsToRemove);
			this.removeRecordsOf(idsToRemove);

			this.conversations = this.conversations.filter((c) => !idsToRemove.has(c.id));
			this.notifyConversationsDeleted([...idsToRemove]);

			if (activeWasDeleted) {
				tabsStore.removeTabs([...idsToRemove]);
				await this.leaveDeletedConversation();
			} else {
				tabsStore.removeTabs([...idsToRemove]);
			}

			toast.success(
				idsToRemove.size === 1
					? 'Conversation deleted'
					: `${idsToRemove.size} conversations deleted`
			);
		} catch (error) {
			console.error('Failed to bulk delete conversations:', error);
			toast.error('Failed to delete conversations');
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
		if (convIds.length === 0) return;

		const ids = [...new Set(convIds.flatMap((id) => collectForkFamily(this.conversations, id)))];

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
		if (convIds.length === 0) return;

		try {
			const updates = await DatabaseService.bulkToggleSessionPins(convIds);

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
		draft?: { message: string; files: ChatUploadedFile[] }
	): Promise<string> {
		const conversationName = name || `Chat ${new Date().toLocaleString()}`;
		// The tool policy is seeded from the current defaults: edits made inside
		// the conversation afterwards live on its row and do not flow back into
		// the defaults. Working directory picked on the new-chat screen gets
		// threaded in here too, then cleared so it doesn't bleed onto subsequent
		// new chats.
		// a folder is an agent session's: without `--agent` a chat starts in none (the folder picked
		// stays remembered for the next agent session)
		const pendingFolders = agentMode.fromServer ? this.preferences.pendingFolders : [];
		const conversation = await DatabaseService.createSession(conversationName, {
			// started with the agent on, it is an agent session
			agent: agentMode.fromServer,
			cwd: pendingFolders[0],
			folders: pendingFolders.length > 1 ? [...pendingFolders] : undefined,
			groupId: this.preferences.pendingGroupId ?? undefined,
			reasoningEffort: this.preferences.pendingReasoningEffort,
			...this.preferences.getToolPolicySnapshot()
		});

		this.preferences.pendingFolders = [];
		this.preferences.pendingGroupId = null;

		// the Worktree box ticked: each folder's repository gets a worktree of the session's own,
		// made now that the session has an id to name it by; the folders picked stay the ones it
		// shows. Tools work in the first folder's, and in a folder outside a repository itself. The
		// map is kept even when empty, so a folder added later gets a worktree too
		if (
			pendingFolders.length > 0 &&
			settingsStore.config[SETTINGS_KEYS.AGENTIC_USE_WORKTREE_FOR_CWD] === true
		) {
			const worktrees: Record<string, string> = {};

			for (const folder of pendingFolders) {
				const worktree = await WorktreeService.create(folder, conversation.id);

				if (worktree) worktrees[folder] = worktree;
			}

			conversation.worktrees = worktrees;
			conversation.worktree = worktrees[pendingFolders[0]];
			await DatabaseService.updateSession(conversation.id, {
				worktree: conversation.worktree,
				worktrees
			});
		}

		this.conversations = [conversation, ...this.conversations];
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
	 * Deletes all conversations and their messages
	 */
	async deleteAll(): Promise<void> {
		try {
			const allConversations = await DatabaseService.getAllSessions();
			const allIds = allConversations.map((c) => c.id);

			await DatabaseService.bulkDeleteSessions(allIds);
			this.removeWorktreesOf(allIds, allConversations);

			this.clearActiveConversation();
			this.conversations = [];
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
	async deleteConversation(convId: string, options?: { deleteWithForks?: boolean }): Promise<void> {
		try {
			await DatabaseService.deleteSession(convId, options);
			// read from the list before they leave it: the forks too, when they go
			const deleted = options?.deleteWithForks ? this.withForks(convId) : [convId];

			this.removeWorktreesOf(deleted);
			this.removeRecordsOf(deleted);

			if (options?.deleteWithForks) {
				// Collect all descendants recursively
				const idsToRemove = new SvelteSet([convId]);
				const queue = [convId];

				while (queue.length > 0) {
					const parentId = queue.pop()!;

					for (const c of this.conversations) {
						if (c.forkedFromConversationId === parentId && !idsToRemove.has(c.id)) {
							idsToRemove.add(c.id);
							queue.push(c.id);
						}
					}
				}
				this.conversations = this.conversations.filter((c) => !idsToRemove.has(c.id));

				if (this.activeConversation && idsToRemove.has(this.activeConversation.id)) {
					tabsStore.removeTabs([...idsToRemove]);
					await this.leaveDeletedConversation();
				} else {
					tabsStore.removeTabs([...idsToRemove]);
				}

				this.notifyConversationsDeleted([...idsToRemove]);
			} else {
				// Reparent direct children to deleted conv's parent (or promote to top-level)
				const deletedConv = this.conversations.find((c) => c.id === convId);
				const newParent = deletedConv?.forkedFromConversationId;

				this.conversations = this.conversations
					.filter((c) => c.id !== convId)
					.map((c) =>
						c.forkedFromConversationId === convId
							? { ...c, forkedFromConversationId: newParent }
							: c
					);

				if (this.activeConversation?.id === convId) {
					tabsStore.removeTabs([convId]);
					await this.leaveDeletedConversation();
				} else {
					tabsStore.removeTabs([convId]);
				}

				this.notifyConversationsDeleted([convId]);
			}
		} catch (error) {
			console.error('Failed to delete conversation:', error);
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

		try {
			const newConv = await DatabaseService.forkSession(this.activeConversation.id, messageId, {
				// the fork dialog still speaks `name`; the row keeps the title
				includeAttachments: options.includeAttachments,
				title: options.name
			});

			this.conversations = [newConv, ...this.conversations];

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
		return await DatabaseService.getSessionMessages(convId);
	}

	/**
	 * Gets conversations and their messages from the database for export.
	 * @param convIds - Conversation IDs
	 * @returns List of conversations with messages, ordered by the input IDs
	 */
	async getConversationsForExport(convIds: string[]): Promise<ExportedSession[]> {
		const [fetched, groups] = await Promise.all([
			DatabaseService.getSessionsWithMessages(convIds),
			DatabaseService.getAllGroups()
		]);
		const groupsById = new Map(groups.map((group) => [group.id, group]));

		return convIds
			.map((id) => fetched.get(id))
			.filter((entry): entry is ExportedSession => entry !== undefined)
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
		data: ExportedSessions
	): Promise<{ imported: DatabaseSession[]; skipped: DatabaseSession[] }> {
		const result = await DatabaseService.importSessions(Array.isArray(data) ? data : [data]);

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
				await MigrationService.runAllMigrations();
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
	 * An agent session llama-server cannot run now, being without `--agent`: shown, read-only.
	 * Nothing is until the server has said what it offers.
	 */
	isUnavailable(session: DatabaseSession | null | undefined): boolean {
		return !!session && agentMode.settled && !agentMode.fromServer && isAgentSession(session);
	}

	/**
	 * Loads a specific conversation and its messages
	 * @param convId - The conversation ID to load
	 * @returns True if conversation was loaded successfully
	 */
	async loadConversation(convId: string): Promise<boolean> {
		try {
			const conversation = await DatabaseService.getSession(convId);

			if (!conversation) {
				return false;
			}

			// Drop any folders the user drafted on the empty new-chat screen -
			// they don't belong to this conversation.
			this.preferences.pendingFolders = [];

			// a coding agent's chat is made again from its record when that changed
			if (await harnessSessionsStore.rebuild(conversation)) {
				return this.loadConversation(convId);
			}

			const allMessages = await DatabaseService.getSessionMessages(convId);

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
		const conversations = await DatabaseService.getAllSessions();

		this.conversations = conversations;
	}

	/**
	 * Navigates to a specific sibling branch by updating currNode and refreshing messages.
	 * @param siblingId - The sibling message ID to navigate to
	 */
	async navigateToSibling(siblingId: string): Promise<void> {
		if (!this.activeConversation) return;

		const allMessages = await DatabaseService.getSessionMessages(this.activeConversation.id);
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
	 * @param options.inNewTab - With Session tabs on, open it in a tab of
	 *   its own, like the tab bar's "+", so the open chat keeps its tab
	 */
	async openNewChat({ inNewTab = false } = {}): Promise<void> {
		if (inNewTab && settingsStore.sessionTabs) await tabsStore.openInNewTab(NEW_CHAT_TAB_ID);

		this.clearActiveConversation();
		this.preferences.pendingGroupId = null;
		await goto(resolve(ROUTES.START));
	}

	/**
	 * Refreshes active messages based on currNode after branch navigation.
	 */
	async refreshActiveMessages(): Promise<void> {
		if (!this.activeConversation) return;

		const allMessages = await DatabaseService.getSessionMessages(this.activeConversation.id);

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
		const ids = collectForkFamily(this.conversations, convId);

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
		const ids = new Set(collectForkFamily(this.conversations, convId));

		try {
			await DatabaseService.setSessionsGroup([...ids], groupId);

			for (const conversation of this.conversations) {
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
	 * Saves what a session is about, as its agent wrote it with update_session: the line under
	 * its title in the sidebar. Leaves its place in the list as it is.
	 * @param summary - The summary, empty to clear it
	 */
	async setSessionSummary(convId: string, summary: string): Promise<void> {
		const updates = { summary: summary || undefined };

		await DatabaseService.updateSession(convId, updates);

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
		try {
			const newPinnedState = await DatabaseService.toggleSessionPin(convId);

			if (newPinnedState && this.conversations.find((c) => c.id === convId)?.archived)
				await this.setConversationArchived(convId, false);

			this.applyConversationUpdate(convId, { pinned: newPinnedState });

			return newPinnedState;
		} catch (error) {
			console.error('Failed to toggle conversation pin:', error);

			return false;
		}
	}

	/**
	 * Updates the title of a conversation.
	 * @param convId - The conversation ID to update
	 * @param name - The new title for the conversation
	 */
	async updateConversationName(convId: string, name: string): Promise<void> {
		try {
			await DatabaseService.updateSession(convId, { title: name });

			this.applyConversationUpdate(convId, { title: name });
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

		if (!targetId) return;

		const now = Date.now();
		const chatIndex = this.conversations.findIndex((c) => c.id === targetId);

		if (chatIndex !== -1) {
			this.conversations[chatIndex].lastModified = now;
			const updatedConv = this.conversations.splice(chatIndex, 1)[0];

			this.conversations = [updatedConv, ...this.conversations];
		}

		if (this.activeConversation?.id === targetId) {
			this.activeConversation.lastModified = now;
		}

		DatabaseService.updateSession(targetId, { lastModified: now }).catch((error) =>
			console.error('Failed to update conversation timestamp:', error)
		);
	}

	/**
	 * Updates the current node of the active conversation
	 * @param nodeId - The new current node ID
	 */
	async updateCurrentNode(nodeId: string): Promise<void> {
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

	/**
	 * Leaves the open conversation once it is deleted: straight to the new-chat screen, never through
	 * a neighbouring tab, which would show another conversation on the way.
	 */
	private async leaveDeletedConversation(): Promise<void> {
		this.clearActiveConversation();
		await goto(resolve(ROUTES.START));
	}

	private notifyConversationsDeleted(convIds: string[]): void {
		if (convIds.length === 0) return;

		for (const listener of this.conversationDeletionListeners) {
			listener(convIds);
		}
	}

	/**
	 *
	 *
	 * Import & Export
	 *
	 *
	 */

	/**
	 * Deletes the coding agent's record of the sessions deleted, in the background: the next
	 * listing of its sessions would bring them back. Deleting every chat keeps them.
	 * @param ids - The sessions deleted, still in the list
	 */
	private removeRecordsOf(ids: Iterable<string>): void {
		const deleted = new Set(ids);

		void harnessSessionsStore.remove(this.conversations.filter((c) => deleted.has(c.id)));
	}

	/**
	 * Removes the worktrees of the sessions deleted, in the background, each only while it holds no
	 * work: one with changes stays, and a toast says where. Their branches stay either way.
	 * @param ids - The sessions deleted
	 * @param sessions - The sessions as they were, the deleted ones still among them
	 */
	private removeWorktreesOf(ids: Iterable<string>, sessions = this.conversations): void {
		const deleted = new Set(ids);
		// a fork shares its parent's worktrees: one stays while a session left still works in it
		const inUse = new Set(sessions.filter((c) => !deleted.has(c.id)).flatMap(worktreesOf));
		const paths = new Set(sessions.filter((c) => deleted.has(c.id)).flatMap(worktreesOf));

		for (const path of paths) {
			if (inUse.has(path)) continue;

			void WorktreeService.remove(path).then((result) => {
				if (result === WorktreeRemoval.KEPT) toast.warning(WORKTREE_KEPT_MESSAGE(path));
			});
		}
	}

	/** A conversation and every fork below it, the ones that go when it goes with its forks. */
	private withForks(convId: string): string[] {
		const ids = [convId];

		for (let i = 0; i < ids.length; i++) {
			for (const c of this.conversations) {
				if (c.forkedFromConversationId === ids[i] && !ids.includes(c.id)) ids.push(c.id);
			}
		}

		return ids;
	}
}

export const conversationsStore = new ConversationsStore();
