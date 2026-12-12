/**
 * harnessSessionsStore - The coding agent's own sessions as the record of its chats
 *
 * With Pi as the harness (`llama serve --agent pi`), a chat's record is Pi's session file on the
 * server's machine, in Pi's own store, which `pi --resume` in a terminal reads too. The sidebar
 * gets a row for each of Pi's sessions, a session started in a terminal included. The messages
 * here are a copy, made again from Pi's file when it changed since, and the sync with
 * `--ui-storage` carries only the row: its title, folders and the like.
 */

import { deletePiSession, listPiSessions, readPiSession } from '#lib/chat/agents/pi/index.ts';
import { HARNESS_RUN_LOCALSTORAGE_KEY } from '#lib/chat/constants/index.ts';
import { AgentImportSource } from '#lib/chat/enums/agent-import.enums.ts';
import { DatabaseService } from '#lib/chat/services/database.service.ts';
// direct import between stores, not via the barrel, to avoid circular deps
import { harnessStore } from '#lib/chat/stores/harness.svelte.ts';
import type { DatabaseSession } from '#lib/chat/types/index.ts';
import {
	agentImportConversationId,
	buildAgentImportConversation
} from '#lib/chat/utils/agent-import.ts';
import { parsePiSession } from '#lib/chat/utils/agent-import-pi.ts';

const PI = 'pi';
const UNTITLED = 'Pi session';

/** Where the page notes a hosted run in progress, so a reload can follow it again. */
export function hostedRunKey(conversationId: string): string {
	return `${HARNESS_RUN_LOCALSTORAGE_KEY}.${conversationId}`;
}

class HarnessSessionsStore {
	/** When each of Pi's sessions last changed, by Pi's session id, as the server last listed them. */
	private modified = new Map<string, number>();

	/** Whether the agent's record is the session's: one Pi ran, or one of Pi's own. */
	isRecord(row: Pick<DatabaseSession, 'harness'> | null | undefined): boolean {
		return row?.harness === PI;
	}

	/** Marks a chat Pi just ran: its copy here is in step with Pi's file. */
	async ran(conversationId: string, sessionId: string): Promise<void> {
		const harnessSynced = Date.now();

		this.modified.set(sessionId, harnessSynced);
		await DatabaseService.updateSession(conversationId, { harness: PI, harnessSynced });
	}

	/**
	 * Makes the session's messages again from Pi's file when it changed since the copy here was
	 * made, or there is no copy. A run in progress is left alone: its events are the newer copy.
	 * Returns whether the messages were made again.
	 */
	async rebuild(row: DatabaseSession): Promise<boolean> {
		if (!this.isRecord(row) || localStorage.getItem(hostedRunKey(row.id))) return false;

		const sessionId = this.sessionIdOf(row);
		const modified = this.modified.get(sessionId) ?? 0;
		const hasCopy = (await DatabaseService.getSessionMessages(row.id)).length > 0;

		if (hasCopy && modified <= (row.harnessSynced ?? 0)) return false;

		try {
			const session = parsePiSession(await readPiSession(sessionId));
			const built = session && buildAgentImportConversation(session, row.id);

			if (!built) return false;

			await DatabaseService.applyRemoteSession(
				{ ...row, currNode: built.conv.currNode, harnessSynced: Math.max(modified, Date.now()) },
				built.messages
			);

			return true;
		} catch (error) {
			console.error("[harness sessions] Failed to read Pi's session:", error);

			return false;
		}
	}

	/**
	 * Lists Pi's sessions, marks the rows that are Pi's and adds one for each session the list
	 * lacks. Returns whether any row was added or marked.
	 */
	async refresh(): Promise<boolean> {
		await harnessStore.ready;

		if (!harnessStore.isHosted) return false;

		let stored;

		try {
			stored = await listPiSessions();
		} catch (error) {
			console.error("[harness sessions] Failed to list Pi's sessions:", error);

			return false;
		}

		const rows = await DatabaseService.getAllSessions();
		const byId = new Map(rows.map((row) => [this.sessionIdOf(row), row]));

		let changed = false;

		for (const session of stored) {
			this.modified.set(session.id, session.modified);

			const row = byId.get(session.id);

			if (row) {
				// a chat Pi ran before rows were marked
				if (!this.isRecord(row)) {
					await DatabaseService.updateSession(row.id, { harness: PI });
					changed = true;
				}

				continue;
			}

			// one started outside the app: its messages are read from Pi's file when it is opened
			await DatabaseService.applyRemoteSession(
				{
					agent: true,
					currNode: '',
					cwd: session.cwd || undefined,
					harness: PI,
					harnessSessionId: session.id,
					id: agentImportConversationId(AgentImportSource.PI, session.id),
					lastModified: session.modified,
					title: session.title || UNTITLED
				},
				[]
			);
			changed = true;
		}

		return changed;
	}

	/** Deletes Pi's record of the sessions, as their chats are deleted: a listing would bring them back. */
	async remove(rows: DatabaseSession[]): Promise<void> {
		for (const row of rows) {
			if (!this.isRecord(row)) continue;

			const sessionId = this.sessionIdOf(row);

			this.modified.delete(sessionId);

			try {
				await deletePiSession(sessionId);
			} catch (error) {
				console.error("[harness sessions] Failed to delete Pi's session:", error);
			}
		}
	}

	/** The session's id in Pi's record. */
	sessionIdOf(row: Pick<DatabaseSession, 'harnessSessionId' | 'id'>): string {
		return row.harnessSessionId ?? row.id;
	}
}

export const harnessSessionsStore = new HarnessSessionsStore();
