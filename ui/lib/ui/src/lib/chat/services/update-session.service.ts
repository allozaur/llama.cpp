/**
 * Executor of the update_session browser tool. Every change goes through the stores, so the
 * sidebar follows it and the tool does not depend on how sessions are stored.
 */

// direct imports between stores, not via the barrel, to avoid circular deps
import { conversationsStore } from '#lib/chat/stores/conversations/index.svelte.ts';
import { groupsStore } from '#lib/chat/stores/groups.svelte.ts';
import type { DatabaseSession } from '#lib/chat/types/database.js';
import type { ToolExecutionResult } from '#lib/chat/types/index.ts';
import { parseUpdateSessionParams, UpdateSessionError } from '#lib/chat/utils/index.ts';

function findSession(convId: string | undefined): DatabaseSession {
	if (!convId) throw new UpdateSessionError('there is no current session, give conv_id');

	const session = conversationsStore.conversations.find((c) => c.id === convId);

	if (!session) throw new UpdateSessionError(`no session has conv_id ${convId}`);

	return session;
}

// titles and group names are user data, JSON quoting escapes quotes and newlines
function describe(session: DatabaseSession): string {
	return `${JSON.stringify(session.title)} (conv_id: ${session.id})`;
}

async function moveToGroup(convId: string, name: string): Promise<string> {
	if (!name) {
		await conversationsStore.setConversationGroup(convId, null);

		return 'taken out of its group';
	}

	await groupsStore.initialize();

	const wanted = name.toLowerCase();
	const existing = groupsStore.groups.find((group) => group.name.toLowerCase() === wanted);
	const group = existing ?? (await groupsStore.create(name));

	if (!group) throw new UpdateSessionError(`could not create the group ${JSON.stringify(name)}`);

	await conversationsStore.setConversationGroup(convId, group.id);

	return `moved to the ${existing ? '' : 'new '}group ${JSON.stringify(group.name)}`;
}

export class UpdateSessionService {
	static async executeTool(
		args: Record<string, unknown>,
		currentConversationId?: string
	): Promise<ToolExecutionResult> {
		try {
			const params = parseUpdateSessionParams(args);
			const session = findSession(params.convId ?? currentConversationId);
			const { id } = session;
			const done: string[] = [];

			if (params.title !== undefined) {
				await conversationsStore.updateConversationName(id, params.title);
				done.push('title set');
			}

			if (params.summary !== undefined) {
				await conversationsStore.setSessionSummary(id, params.summary);
				done.push(params.summary ? 'summary set' : 'summary cleared');
			}

			if (params.group !== undefined) done.push(await moveToGroup(id, params.group));

			if (params.archived !== undefined) {
				await conversationsStore.setConversationArchived(id, params.archived);
				done.push(params.archived ? 'archived' : 'brought back from the archive');
			}

			if (params.pinned !== undefined) {
				if (!!session.pinned !== params.pinned) await conversationsStore.toggleConversationPin(id);

				done.push(params.pinned ? 'pinned' : 'unpinned');
			}

			return {
				content: `Updated session ${describe(findSession(id))}: ${done.join(', ')}.`,
				isError: false
			};
		} catch (err) {
			if (err instanceof UpdateSessionError)
				return { content: `Error: ${err.message}`, isError: true };

			throw err;
		}
	}
}
