/**
 * sessionSyncStore - Keeps this browser's sessions in step with the copy llama-server keeps on disk
 *
 * With `--ui-storage`, llama-server keeps the record of every session and of the sidebar's groups
 * in ~/.llama/sessions, and each browser's IndexedDB is a synced copy of it. A write here goes up
 * shortly after it is made; what other browsers wrote comes down when the app starts and whenever
 * its window gets focus. Every document carries a revision: a write based on an older one is
 * refused, and the two copies are merged, with the messages of both and this browser's row.
 */

import {
	API_STORAGE_GROUPS,
	API_STORAGE_SESSIONS,
	SESSION_SYNC_DEBOUNCE_MS,
	SESSION_SYNC_REVISIONS_LOCALSTORAGE_KEY
} from '#lib/chat/constants/index.ts';
import { type DatabaseChange, DatabaseService } from '#lib/chat/services/database.service.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { conversationsStore } from '#lib/chat/stores/conversations/index.svelte.ts';
import { groupsStore } from '#lib/chat/stores/groups.svelte.ts';
import { harnessSessionsStore } from '#lib/chat/stores/harness-sessions.svelte.ts';
import type { DatabaseSession, Group } from '#lib/chat/types/index.ts';
import {
	ApiError,
	apiFetch,
	apiFetchWithParams,
	mergeById,
	mergeSessionMessages,
	mergeSessionRows
} from '#lib/chat/utils/index.ts';
import { browser } from '$app/env';

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

interface StoredSession {
	messages: DatabaseMessage[];
	rev: number;
	session: DatabaseSession;
}

interface StoredGroups {
	groups: Group[];
	rev: number;
}

type SessionIndex = Record<string, { deleted?: boolean; rev: number }>;

/** What this browser last had in step with the record: none yet for what it never synced */
interface Revisions {
	groups?: number;
	/** Each session's row as it was then, the base a conflict is merged from */
	rows: Record<string, DatabaseSession>;
	sessions: Record<string, number>;
}

function readRevisions(): Revisions {
	try {
		const raw = localStorage.getItem(SESSION_SYNC_REVISIONS_LOCALSTORAGE_KEY);

		return raw ? { rows: {}, ...(JSON.parse(raw) as Revisions) } : { rows: {}, sessions: {} };
	} catch {
		return { rows: {}, sessions: {} };
	}
}

function sessionPath(id: string): string {
	return `${API_STORAGE_SESSIONS}/${encodeURIComponent(id)}`;
}

class SessionSyncStore {
	/** Whether llama-server keeps the sessions, and this browser syncs with it */
	isEnabled = $state(false);

	private dirty = new Set<string>();
	private groupsDirty = false;
	private queue: Promise<unknown> = Promise.resolve();
	private rescanAll = false;
	private revisions: Revisions = { rows: {}, sessions: {} };
	private timer: ReturnType<typeof setTimeout> | undefined;

	/** Starts syncing when llama-server keeps the sessions; a server without `--ui-storage` answers 403 */
	async start(): Promise<void> {
		if (!browser || this.isEnabled) return;

		let index: SessionIndex;

		try {
			index = await apiFetch<SessionIndex>(API_STORAGE_SESSIONS);
		} catch {
			return;
		}

		this.isEnabled = true;
		this.revisions = readRevisions();
		DatabaseService.onChange((change) => this.track(change));
		window.addEventListener('focus', () => void this.enqueue(() => this.pull()));

		await this.enqueue(() => this.pull(index));
	}

	// one sync step at a time: a pull and a push of the same session must not interleave
	private enqueue(task: () => Promise<void>): Promise<void> {
		const run = this.queue.then(task).catch((error) => console.warn('[session sync]', error));

		this.queue = run;

		return run;
	}

	private async fetchSession(id: string): Promise<StoredSession | null> {
		try {
			return await apiFetch<StoredSession>(sessionPath(id));
		} catch (error) {
			if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) return null;

			throw error;
		}
	}

	private async flush(): Promise<void> {
		if (this.rescanAll) {
			this.rescanAll = false;

			for (const session of await DatabaseService.getAllSessions()) this.dirty.add(session.id);
			for (const id of Object.keys(this.revisions.sessions)) this.dirty.add(id);
		}

		const ids = [...this.dirty];

		this.dirty.clear();

		for (const id of ids) {
			try {
				await this.push(id);
			} catch (error) {
				// llama-server is away: the session goes up with the next sync
				this.dirty.add(id);
				console.warn('[session sync]', error);
			}
		}

		if (this.groupsDirty) {
			this.groupsDirty = false;
			await this.pushGroups();
		}

		this.saveRevisions();
	}

	private forget(id: string): void {
		delete this.revisions.sessions[id];
		delete this.revisions.rows[id];
	}

	/** Brings in what other browsers wrote, and sends what the record lacks */
	private async pull(known?: SessionIndex): Promise<void> {
		const index = known ?? (await apiFetch<SessionIndex>(API_STORAGE_SESSIONS));

		let listChanged = false;

		for (const [id, entry] of Object.entries(index)) {
			// a session changed here meets the other browser's edit when it goes up, and is merged then
			if (this.revisions.sessions[id] === entry.rev || this.dirty.has(id)) continue;

			if (entry.deleted) {
				if (await DatabaseService.getSession(id)) {
					await DatabaseService.applyRemoteSessionDeletion(id);
					listChanged = true;
				}

				this.remember(id, entry.rev);

				continue;
			}

			const remote = await this.fetchSession(id);

			if (!remote) continue;

			await DatabaseService.applyRemoteSession(remote.session, remote.messages);
			this.remember(id, remote.rev, remote.session);
			listChanged = true;
			await this.reloadIfActive(id);
		}

		// sessions the record doesn't have, or no longer has (its folder was cleared): send them
		for (const session of await DatabaseService.getAllSessions()) {
			if (session.id in index) continue;

			this.forget(session.id);
			this.dirty.add(session.id);
		}

		await this.pullGroups();
		this.saveRevisions();

		if (listChanged) await conversationsStore.loadConversations();

		if (this.dirty.size > 0 || this.groupsDirty) this.schedule();
	}

	private async pullGroups(): Promise<void> {
		if (this.groupsDirty) return;

		const remote = await apiFetch<StoredGroups>(API_STORAGE_GROUPS);

		if (remote.rev === this.revisions.groups) return;

		const local = await DatabaseService.getAllGroups();

		// the first time this browser meets the record, its own groups join the ones already there
		if (this.revisions.groups === undefined) {
			const merged = mergeById(remote.groups, local);

			this.groupsDirty = merged.length > remote.groups.length;
			await DatabaseService.applyRemoteGroups(merged);
		} else {
			await DatabaseService.applyRemoteGroups(remote.groups);
		}

		this.revisions.groups = remote.rev;
		await groupsStore.reload();
	}

	private async push(id: string): Promise<void> {
		const session = await DatabaseService.getSession(id);
		const rev = this.revisions.sessions[id] ?? 0;

		try {
			if (!session) {
				// never sent: nothing to delete there
				if (!(id in this.revisions.sessions)) return;

				const res = await apiFetchWithParams<{ rev: number }>(
					sessionPath(id),
					{ rev: String(rev) },
					{ method: 'DELETE' }
				);

				this.remember(id, res.rev);

				return;
			}

			// a coding agent's chat keeps its messages in the agent's own record: only the row goes up
			const messages = harnessSessionsStore.isRecord(session)
				? []
				: await DatabaseService.getSessionMessages(id);
			const res = await apiFetch<{ rev: number }>(sessionPath(id), {
				body: JSON.stringify({ messages, rev, session }),
				method: 'POST'
			});

			this.remember(id, res.rev, session);
		} catch (error) {
			if (!(error instanceof ApiError) || error.status !== HTTP_CONFLICT) throw error;

			await this.resolveConflict(id, session);
		}
	}

	private async pushGroups(): Promise<void> {
		const groups = await DatabaseService.getAllGroups();

		try {
			const res = await apiFetch<{ rev: number }>(API_STORAGE_GROUPS, {
				body: JSON.stringify({ groups, rev: this.revisions.groups ?? 0 }),
				method: 'POST'
			});

			this.revisions.groups = res.rev;
		} catch (error) {
			if (!(error instanceof ApiError) || error.status !== HTTP_CONFLICT) throw error;

			const remote = await apiFetch<StoredGroups>(API_STORAGE_GROUPS);

			await DatabaseService.applyRemoteGroups(mergeById(remote.groups, groups));
			this.revisions.groups = remote.rev;
			await groupsStore.reload();
			this.groupsDirty = true;
			this.schedule();
		}
	}

	private async reloadIfActive(id: string): Promise<void> {
		if (conversationsStore.activeConversation?.id === id)
			await conversationsStore.loadConversation(id);
	}

	/** Notes the revision, and the row when there is one, this browser is now in step with */
	private remember(id: string, rev: number, row?: DatabaseSession): void {
		this.revisions.sessions[id] = rev;

		if (row) this.revisions.rows[id] = row;
		else delete this.revisions.rows[id];
	}

	/** Another browser wrote the session since this one last had it: merge the two, then send the result */
	private async resolveConflict(id: string, local: DatabaseSession | undefined): Promise<void> {
		const remote = await this.fetchSession(id);

		if (!local) {
			// deleted here, edited there: the edit wins
			if (remote) {
				await DatabaseService.applyRemoteSession(remote.session, remote.messages);
				this.remember(id, remote.rev, remote.session);
				await conversationsStore.loadConversations();
			}

			return;
		}

		if (!remote) {
			// edited here, deleted there: the edit wins, written over the deletion
			const index = await apiFetch<SessionIndex>(API_STORAGE_SESSIONS);

			this.remember(id, index[id]?.rev ?? 0);
		} else {
			const session = mergeSessionRows(this.revisions.rows[id], local, remote.session);
			const messages = mergeSessionMessages(
				remote.messages,
				await DatabaseService.getSessionMessages(id)
			);

			await DatabaseService.applyRemoteSession(session, messages);
			// what goes up next is based on the record's copy: it is the base from now on
			this.remember(id, remote.rev, remote.session);
			await this.reloadIfActive(id);
		}

		this.dirty.add(id);
		this.schedule();
	}

	private saveRevisions(): void {
		localStorage.setItem(SESSION_SYNC_REVISIONS_LOCALSTORAGE_KEY, JSON.stringify(this.revisions));
	}

	private schedule(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.enqueue(() => this.flush()), SESSION_SYNC_DEBOUNCE_MS);
	}

	private track(change: DatabaseChange): void {
		for (const id of change.sessionIds) this.dirty.add(id);

		this.groupsDirty ||= change.groups;
		this.rescanAll ||= change.all;
		this.schedule();
	}
}

export const sessionSyncStore = new SessionSyncStore();
