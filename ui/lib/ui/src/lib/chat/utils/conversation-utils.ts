/**
 * Utility functions for conversation data manipulation
 */
import type { SessionFolder } from './path-display';
import { MessageRole } from '#lib/chat/enums/index.ts';
import type { DatabaseMessage, DatabaseSession } from '#lib/chat/types/index.ts';

/**
 * The folder a session's tools run in: its own git worktree when it has one, else the folder the
 * user picked, which is what the session shows as its working directory either way.
 */
export function toolCwdOf(
	session: Pick<DatabaseSession, 'cwd' | 'worktree'> | null | undefined
): string | undefined {
	return session?.worktree ?? session?.cwd;
}

/** Every folder a session works in, `cwd` first: one for a row from before the list, or none. */
export function foldersOf(
	session: Pick<DatabaseSession, 'cwd' | 'folders'> | null | undefined
): string[] {
	if (session?.folders?.length) return session.folders;

	return session?.cwd ? [session.cwd] : [];
}

/** The worktree a session's folder works in, when it has one; `cwd`'s may predate the map. */
export function worktreeOfFolder(
	session: Pick<DatabaseSession, 'cwd' | 'worktree' | 'worktrees'> | null | undefined,
	folder: string
): string | undefined {
	return session?.worktrees?.[folder] ?? (folder === session?.cwd ? session?.worktree : undefined);
}

/** A session's folders, each with the worktree its tools work in there, the first the `cwd`. */
export function sessionFolders(
	session: Pick<DatabaseSession, 'cwd' | 'folders' | 'worktree' | 'worktrees'> | null | undefined
): SessionFolder[] {
	return foldersOf(session).map((folder) => ({
		folder,
		worktree: worktreeOfFolder(session, folder)
	}));
}

/** Whether a session started with the Worktree box ticked, so every folder added gets a worktree. */
export function usesWorktrees(
	session: Pick<DatabaseSession, 'worktree' | 'worktrees'> | null | undefined
): boolean {
	return Boolean(session?.worktrees || session?.worktree);
}

/** Every worktree a session made, each once: the ones of folders since removed too. */
export function worktreesOf(
	session: Pick<DatabaseSession, 'worktree' | 'worktrees'> | null | undefined
): string[] {
	const paths = [session?.worktree, ...Object.values(session?.worktrees ?? {})];

	return [...new Set(paths.filter((path): path is string => Boolean(path)))];
}

/** Whether a session is an agent one, by its mark, or for a row from before it, by its folder. */
export function isAgentSession(
	session: Pick<DatabaseSession, 'agent' | 'cwd' | 'worktree'> | null | undefined
): boolean {
	return session?.agent ?? Boolean(session?.cwd || session?.worktree);
}

/**
 * Model that generated the conversation's latest assistant message, or null
 * when no assistant message carries one.
 */
export function getConversationModel(messages: readonly DatabaseMessage[]): string | null {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];

		if (message.role === MessageRole.ASSISTANT && message.model) return message.model;
	}

	return null;
}

/**
 * Creates a map of conversation IDs to their message counts from exported conversation data
 * @param exportedData - Array of exported conversations with their messages
 * @returns Map of conversation ID to message count
 */
export function createMessageCountMap(
	exportedData: Array<{ conv: DatabaseSession; messages: DatabaseMessage[] }>
): Map<string, number> {
	const countMap = new Map<string, number>();

	for (const item of exportedData) {
		countMap.set(item.conv.id, item.messages.length);
	}

	return countMap;
}

export interface ConversationTreeItem {
	conversation: DatabaseSession;
	depth: number;
}

// Pinned conversations first, then by lastModified descending
const comparePinnedThenRecent = (a: DatabaseSession, b: DatabaseSession) => {
	if (a.pinned && !b.pinned) return -1;

	if (!a.pinned && b.pinned) return 1;

	return b.lastModified - a.lastModified;
};

/**
 * Collects the whole fork family of a conversation: the original it was forked
 * from, up the chain, and every fork below that original, at any depth.
 *
 * @param convs - Conversations to search
 * @param convId - Any conversation of the family
 * @returns IDs of every conversation in the family, the original first
 */
export function collectForkFamily(convs: DatabaseSession[], convId: string): string[] {
	const byId = new Map(convs.map((conv) => [conv.id, conv]));

	let rootId = convId;
	let parentId = byId.get(convId)?.forkedFromConversationId;

	while (parentId && byId.has(parentId)) {
		rootId = parentId;
		parentId = byId.get(parentId)?.forkedFromConversationId;
	}

	const ids = [rootId];

	for (let i = 0; i < ids.length; i++) {
		for (const conv of convs) {
			if (conv.forkedFromConversationId === ids[i]) ids.push(conv.id);
		}
	}

	return ids;
}

/**
 * Builds a flat tree of conversations with depth levels for nested forks.
 * Accepts a pre-filtered list so search filtering stays in the component.
 *
 * Output order matches the sidebar render exactly: pinned first, then
 * unpinned by lastModified desc, with forks interleaved under their parents.
 * Range-select / marquee in the sidebar rely on this alignment.
 */
export function buildConversationTree(convs: DatabaseSession[]): ConversationTreeItem[] {
	const childrenByParent = new Map<string, DatabaseSession[]>();
	const forkIds = new Set<string>();

	for (const conv of convs) {
		if (conv.forkedFromConversationId) {
			forkIds.add(conv.id);

			const siblings = childrenByParent.get(conv.forkedFromConversationId) || [];

			siblings.push(conv);
			childrenByParent.set(conv.forkedFromConversationId, siblings);
		}
	}

	const result: ConversationTreeItem[] = [];
	const visited = new Set<string>();

	function walk(conv: DatabaseSession, depth: number) {
		visited.add(conv.id);
		result.push({ conversation: conv, depth });

		const children = childrenByParent.get(conv.id);

		if (children) {
			children.sort(comparePinnedThenRecent);

			for (const child of children) {
				walk(child, depth + 1);
			}
		}
	}

	const roots = convs.filter((c) => !forkIds.has(c.id)).sort(comparePinnedThenRecent);

	for (const root of roots) {
		walk(root, 0);
	}

	for (const conv of convs) {
		if (!visited.has(conv.id)) {
			walk(conv, 1);
		}
	}

	return result;
}
