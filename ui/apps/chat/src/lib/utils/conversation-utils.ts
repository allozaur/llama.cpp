/**
 * Utility functions for conversation data manipulation
 */
import { MessageRole } from '#lib/enums/index.ts';
import type { DatabaseConversation, DatabaseMessage } from '#lib/types/index.ts';
import { isTranscriptionOnlyModel } from '#lib/utils/voice-mode.ts';

/** The folder a session's tools run in: its git worktree when it has one, else the picked folder, which the UI shows either way. */
export function toolCwdOf(
	session: Pick<DatabaseConversation, 'cwd' | 'worktree'> | null | undefined
): string | undefined {
	return session?.worktree ?? session?.cwd;
}

/**
 * Model that generated the conversation's latest assistant message, or null
 * when no assistant message carries one.
 */
export function getConversationModel(messages: readonly DatabaseMessage[]): string | null {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];

		if (
			message.role === MessageRole.ASSISTANT &&
			message.model &&
			!isTranscriptionOnlyModel(message.model)
		)
			return message.model;
	}

	return null;
}

/**
 * Creates a map of conversation IDs to their message counts from exported conversation data
 * @param exportedData - Array of exported conversations with their messages
 * @returns Map of conversation ID to message count
 */
export function createMessageCountMap(
	exportedData: Array<{ conv: DatabaseConversation; messages: DatabaseMessage[] }>
): Map<string, number> {
	const countMap = new Map<string, number>();

	for (const item of exportedData) {
		countMap.set(item.conv.id, item.messages.length);
	}

	return countMap;
}

export interface ConversationTreeItem {
	conversation: DatabaseConversation;
	depth: number;
}

/** How far past its only neighbour a conversation is placed, at either end of a section. */
const CONVERSATION_ORDER_EDGE_STEP = 1;
/** What a conversation sorts by, highest first: where a drag left it, else when it was last active. */
const conversationSortKey = (conversation: DatabaseConversation) =>
	conversation.order ?? (conversation.parentSessionId ? 0 : conversation.lastModified);

/**
 * The order that places a conversation between two others of its section.
 *
 * @param above - The conversation it goes under, if any
 * @param below - The conversation it goes over, if any
 * @returns The order to store, or null with no neighbour to place it by
 */
export function conversationOrderBetween(
	above: DatabaseConversation | undefined,
	below: DatabaseConversation | undefined
): number | null {
	if (above && below) return (conversationSortKey(above) + conversationSortKey(below)) / 2;

	if (above) return conversationSortKey(above) - CONVERSATION_ORDER_EDGE_STEP;

	if (below) return conversationSortKey(below) + CONVERSATION_ORDER_EDGE_STEP;

	return null;
}

// Pinned conversations first, then where a drag left them or by lastModified, descending
const comparePinnedThenRecent = (a: DatabaseConversation, b: DatabaseConversation) => {
	if (a.pinned && !b.pinned) return -1;

	if (!a.pinned && b.pinned) return 1;

	return conversationSortKey(b) - conversationSortKey(a);
};

/**
 * Collects the whole fork family of a conversation: the original it was forked
 * from, up the chain, and every fork below that original, at any depth.
 *
 * @param convs - Conversations to search
 * @param convId - Any conversation of the family
 * @returns IDs of every conversation in the family, the original first
 */
function parentIdOf(conv: DatabaseConversation | undefined): string | undefined {
	return conv?.parentSessionId || conv?.forkedFromConversationId;
}

export function collectForkFamily(convs: DatabaseConversation[], convId: string): string[] {
	const byId = new Map(convs.map((conv) => [conv.id, conv]));

	let rootId = convId;

	const seen = new Set<string>([convId]);

	let parentId = parentIdOf(byId.get(convId));

	while (parentId && byId.has(parentId) && !seen.has(parentId)) {
		seen.add(parentId);
		rootId = parentId;
		parentId = parentIdOf(byId.get(parentId));
	}

	const ids = [rootId];

	for (let i = 0; i < ids.length; i++) {
		for (const conv of convs) {
			if (parentIdOf(conv) === ids[i] && !ids.includes(conv.id)) ids.push(conv.id);
		}
	}

	return ids;
}

/**
 * Builds a flat tree of conversations with depth levels for nested sub-sessions and forks.
 * Accepts a pre-filtered list so search filtering stays in the component.
 *
 * Output order matches the sidebar render exactly: pinned first, then
 * unpinned by lastModified desc, with sub-sessions and forks interleaved under their parents.
 * Range-select / marquee in the sidebar rely on this alignment.
 */
export function buildConversationTree(convs: DatabaseConversation[]): ConversationTreeItem[] {
	const childrenByParent = new Map<string, DatabaseConversation[]>();
	const childIds = new Set<string>();

	for (const conv of convs) {
		const parentId = parentIdOf(conv);

		if (parentId) {
			childIds.add(conv.id);

			const siblings = childrenByParent.get(parentId) || [];

			siblings.push(conv);
			childrenByParent.set(parentId, siblings);
		}
	}

	const result: ConversationTreeItem[] = [];
	const visited = new Set<string>();

	function walk(conv: DatabaseConversation, depth: number) {
		if (visited.has(conv.id)) return;

		visited.add(conv.id);
		result.push({ conversation: conv, depth });

		const children = childrenByParent.get(conv.id);

		if (children) {
			children.sort((a, b) => {
				if (!a.parentSessionId || !b.parentSessionId) return comparePinnedThenRecent(a, b);

				return conversationSortKey(b) - conversationSortKey(a) || a.id.localeCompare(b.id);
			});

			for (const child of children) {
				walk(child, depth + 1);
			}
		}
	}

	const roots = convs.filter((c) => !childIds.has(c.id)).sort(comparePinnedThenRecent);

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
