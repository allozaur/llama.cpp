/**
 * groupsStore - Named sidebar sections the user sorts chats into
 *
 * Mirrors the row-per-group table through DatabaseService, like
 * conversationsStore: every mutation awaits the row write, then applies the
 * change to the loaded list.
 */

import { GROUP_NAME_MAX_LENGTH, SIDEBAR_SECTION_IDS } from '#lib/constants/index.ts';
import { SessionMethod } from '#lib/enums/index.ts';
import { DatabaseService } from '#lib/services/database.service.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { environmentSessions } from '#lib/stores/environment-sessions.svelte.ts';
import { uiStore } from '#lib/stores/ui.svelte.ts';
import type { DatabaseConversation, Group } from '#lib/types/index.ts';
import { uuid } from '#lib/utils/index.ts';
import { browser } from '$app/env';
import { toast } from 'svelte-sonner';

function normalizeName(name: string): string {
	return name.trim().slice(0, GROUP_NAME_MAX_LENGTH);
}

/** A group only the server's sessions carry: their name for it, which is its id too, with no dates. */
function serverGroup(name: string): Group {
	return { createdAt: 0, id: name, name, updatedAt: 0 };
}

class GroupsStore {
	/** Whether the list was read from the database at least once. */
	isInitialized = $state(false);

	/** The browser's own groups, newest first. */
	private local = $state<Group[]>([]);

	private byName = $derived(new Map(this.local.map((group) => [group.name, group])));

	/** Sessions carry their group by name: a name no browser group has becomes a group of its own, after them by name. */
	private all = $derived.by(() => {
		const names: string[] = [];

		for (const { groupId } of environmentSessions.all) {
			if (groupId && !this.byName.has(groupId) && !names.includes(groupId)) names.push(groupId);
		}

		if (names.length === 0) return this.local;

		return [...this.local, ...names.sort((a, b) => a.localeCompare(b)).map(serverGroup)];
	});

	private byId = $derived(new Map(this.groups.map((group) => [group.id, group])));

	private initPromise: Promise<void> | null = null;

	/** All groups: the browser's own, newest first, then the ones only the server's sessions carry. */
	get groups(): Group[] {
		return this.all;
	}

	/**
	 * Creates a group and puts it at the top of the list.
	 *
	 * @param name - The group's name
	 * @returns The created group, or undefined when the name is empty
	 */
	async create(name: string): Promise<Group | undefined> {
		const trimmed = normalizeName(name);

		if (!trimmed) return undefined;

		const now = Date.now();
		const group: Group = { createdAt: now, id: uuid(), name: trimmed, updatedAt: now };

		try {
			await DatabaseService.createGroup(group);
		} catch (error) {
			console.error('Failed to create group:', error);

			return undefined;
		}

		this.local = [group, ...this.local];

		return group;
	}

	get(id: string): Group | undefined {
		return this.byId.get(id);
	}

	/** The group a conversation is in, null when it is in none or its group is gone. */
	groupIdOf(conversation: Pick<DatabaseConversation, 'groupId' | 'server'>): string | null {
		const { groupId, server } = conversation;

		if (!groupId) return null;

		// a session carries its group's name
		const id = server ? (this.byName.get(groupId)?.id ?? groupId) : groupId;

		return this.byId.has(id) ? id : null;
	}

	/**
	 * Reads every group from the database.
	 * Safe to call multiple times: concurrent callers share a single run,
	 * and a failed run can be retried by calling again.
	 */
	initialize(): Promise<void> {
		if (!browser) return Promise.resolve();

		if (this.initPromise) return this.initPromise;

		this.initPromise = (async () => {
			try {
				await this.reload();
				this.isInitialized = true;
			} catch (error) {
				console.error('Failed to load groups:', error);
				this.initPromise = null;
			}
		})();

		return this.initPromise;
	}

	/** The browser's group for an id; a group only the server's sessions carry becomes a new browser group of that name. */
	async localIdOf(id: string): Promise<string | undefined> {
		if (this.local.some((group) => group.id === id)) return id;

		const group = this.get(id);

		return group ? (await this.create(group.name))?.id : undefined;
	}

	/** Reads the groups again, e.g. after an import added some. */
	async reload(): Promise<void> {
		this.local = await DatabaseService.getAllGroups();
	}

	/**
	 * Deletes a group. Its chats stay, out of any group.
	 *
	 * @param id - Group ID
	 */
	async remove(id: string): Promise<void> {
		const group = this.get(id);

		if (!group) return;

		await this.moveSessions(group.name, null);

		if (!this.local.includes(group)) {
			uiStore.forgetSidebarSection(`${SIDEBAR_SECTION_IDS.GROUP_PREFIX}${id}`);

			return;
		}

		try {
			await DatabaseService.deleteGroup(id);
		} catch (error) {
			console.error('Failed to delete group:', error);

			return;
		}

		this.local = this.local.filter((group) => group.id !== id);
		uiStore.forgetSidebarSection(`${SIDEBAR_SECTION_IDS.GROUP_PREFIX}${id}`);

		for (const conversation of conversationsStore.conversations) {
			if (conversation.groupId === id) {
				conversationsStore.applyConversationUpdate(conversation.id, { groupId: undefined });
			}
		}
	}

	/**
	 * Renames a group. An empty name keeps the current one.
	 *
	 * @param id - Group ID
	 * @param name - The new name
	 */
	async rename(id: string, name: string): Promise<void> {
		const trimmed = normalizeName(name);
		const group = this.get(id);

		if (!trimmed || !group) return;

		await this.moveSessions(group.name, trimmed);

		if (!this.local.includes(group)) {
			uiStore.forgetSidebarSection(`${SIDEBAR_SECTION_IDS.GROUP_PREFIX}${id}`);

			return;
		}

		const changes = { name: trimmed, updatedAt: Date.now() };

		try {
			await DatabaseService.updateGroup(id, changes);
		} catch (error) {
			console.error('Failed to rename group:', error);

			return;
		}

		this.local = this.local.map((item) => (item.id === id ? { ...item, ...changes } : item));
	}

	/** Moves the server's sessions of a group to its new name, or out of it with null. */
	private async moveSessions(name: string, to: string | null): Promise<void> {
		if (to === name) return;

		const members = environmentSessions.all.filter((c) => c.groupId === name);
		const results = await Promise.allSettled(
			members.map((c) =>
				environmentSessions
					.client(c.id)
					?.request(SessionMethod.UPDATE, { group: to ?? '', session: c.id })
			)
		);
		const failed = results.filter((result) => result.status === 'rejected');

		if (failed.length > 0) {
			console.error('Failed to update group:', failed[0].reason);
			toast.error(`Failed to move ${failed.length} session${failed.length === 1 ? '' : 's'}`);
		}
	}
}

export const groupsStore = new GroupsStore();
