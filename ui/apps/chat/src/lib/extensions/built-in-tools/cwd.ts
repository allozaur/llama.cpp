import { conversationsStore } from '#lib/stores/index.ts';
import type { DatabaseSession } from '#lib/types/index.ts';

/** The working folder of the conversation a call belongs to, which need not be the one open. */
export function conversationCwd(conversationId: string): DatabaseSession['cwd'] {
	const active = conversationsStore.activeConversation;

	if (active?.id === conversationId) return active.cwd;

	return conversationsStore.conversations.find(({ id }) => id === conversationId)?.cwd;
}
