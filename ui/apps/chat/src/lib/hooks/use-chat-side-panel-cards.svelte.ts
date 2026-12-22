import { CHAT_SIDE_PANEL_DEFAULT_ORDER, SYSTEM_MESSAGE_PLACEHOLDER } from '#lib/constants/index.ts';
import { ChatSidePanel, MessageRole } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { backgroundTasksStore, chatStore, conversationsStore } from '#lib/stores/index.ts';

/** The system message of the conversation, or of a chat not sent yet; empty for none or the placeholder. */
export function conversationSystemMessage(): string {
	const written = conversationsStore.activeConversation
		? conversationsStore.activeMessages.find((message) => message.role === MessageRole.SYSTEM)
				?.content
		: chatStore.pendingSystemMessage;

	return written && written !== SYSTEM_MESSAGE_PLACEHOLDER ? written.trim() : '';
}

/** A card with nothing to show is left out of the panel. */
export function isChatSidePanelAvailable(panel: ChatSidePanel): boolean {
	if (panel === ChatSidePanel.ENVIRONMENT) return agentMode.server;

	if (panel === ChatSidePanel.BACKGROUND_TASKS) {
		return backgroundTasksStore.available && backgroundTasksStore.tasks.length > 0;
	}

	if (panel === ChatSidePanel.SYSTEM_MESSAGE) return conversationSystemMessage() !== '';

	return true;
}

export function availableChatSidePanels(): ChatSidePanel[] {
	return CHAT_SIDE_PANEL_DEFAULT_ORDER.filter(isChatSidePanelAvailable);
}
