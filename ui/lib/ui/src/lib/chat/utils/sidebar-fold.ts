import type { ConversationTreeItem } from '#lib/chat/utils/index.ts';

/**
 * Whether a sidebar section holds the open session. Folded, such a section still shows that
 * session's row, so it folds and unfolds at once: a height animation would play the rows and the
 * folded row over each other.
 */
export function holdsOpenSession(
	items: ConversationTreeItem[],
	openId: string | undefined
): boolean {
	return Boolean(openId) && items.some(({ conversation }) => conversation.id === openId);
}
