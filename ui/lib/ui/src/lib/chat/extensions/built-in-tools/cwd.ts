import { conversationsStore } from '#lib/chat/stores/index.ts';
import { toolCwdOf } from '#lib/chat/utils/index.ts';

/** The folder the tools work in for the conversation a call belongs to, which need not be the one open. */
export function conversationCwd(conversationId: string): string | undefined {
	const active = conversationsStore.activeConversation;

	if (active?.id === conversationId) return toolCwdOf(active);

	return toolCwdOf(conversationsStore.conversations.find(({ id }) => id === conversationId));
}
