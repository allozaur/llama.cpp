import {
	CHAT_SIDE_PANEL_DEFAULT_ORDER,
	SYSTEM_MESSAGE_PLACEHOLDER
} from '#lib/chat/constants/index.ts';
import { ChatSidePanel, MessageRole, ToolSource } from '#lib/chat/enums/index.ts';
import { hasToolsPanelServers } from '#lib/chat/hooks/use-tools-panel.svelte.ts';
import { agentMode } from '#lib/chat/stores/agent-mode.svelte.ts';
import {
	backgroundTasksStore,
	chatSidePanelStore,
	chatStore,
	conversationsStore,
	toolsStore
} from '#lib/chat/stores/index.ts';

/**
 * The session's own system message, or the one written for a chat not sent yet; empty for none.
 * A placeholder is one nobody has written.
 */
export function sessionSystemMessage(): string {
	const written = conversationsStore.activeConversation
		? conversationsStore.activeMessages.find((message) => message.role === MessageRole.SYSTEM)
				?.content
		: chatStore.pendingSystemMessage;

	return written && written !== SYSTEM_MESSAGE_PLACEHOLDER ? written.trim() : '';
}

/**
 * Whether a card of the session has something to show: the background tasks while one runs, the
 * environment where its tools run, the MCP servers once one is set up, and the system message
 * once one is written. A card with nothing to show is left out, and the + menu offers its row
 * instead. A session read without the agent features (`readOnly`) still says where it worked.
 */
export function isChatSidePanelAvailable(panel: ChatSidePanel, readOnly = false): boolean {
	if (panel === ChatSidePanel.BACKGROUND_TASKS) {
		return backgroundTasksStore.available && backgroundTasksStore.tasks.length > 0;
	}

	if (panel === ChatSidePanel.ENVIRONMENT) return agentMode.fromServer || readOnly;

	// the Enable MCP setting, on by default, as for the + menu's row
	if (panel === ChatSidePanel.MCP_SERVERS) {
		return (
			agentMode.enabled && toolsStore.isSourceEnabled(ToolSource.MCP) && hasToolsPanelServers()
		);
	}

	if (panel === ChatSidePanel.SYSTEM_MESSAGE) return sessionSystemMessage() !== '';

	return true;
}

/**
 * The card is beside the chat with its controls in sight, and has something to show: the + menu
 * leaves out its row meanwhile.
 */
export function isChatSidePanelInSight(panel: ChatSidePanel): boolean {
	return chatSidePanelStore.isInSight(panel) && isChatSidePanelAvailable(panel);
}

/** Every card there is one for, in the cards' default order. */
export function availableChatSidePanels(readOnly = false): ChatSidePanel[] {
	return CHAT_SIDE_PANEL_DEFAULT_ORDER.filter((panel) => isChatSidePanelAvailable(panel, readOnly));
}
