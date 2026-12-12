import { BACKGROUND_TASKS_DIALOG_TITLE } from '#lib/chat/constants/background-tasks.constants.ts';
import { ENVIRONMENT_PANEL_TITLE } from '#lib/chat/constants/environment.constants.ts';
import { ChatSidePanel } from '#lib/chat/enums/index.ts';

/** The MCP servers card's name; the + menu's own row is named in ATTACHMENT_MENU_TEXT. */
export const MCP_SERVERS_PANEL_TITLE = 'MCP servers';

/** The Context card's name, on the card and in the side panel's menu. */
export const CONTEXT_PANEL_TITLE = 'Context';

/** The System message card: the session's own system message, read and written there. */
export const SYSTEM_MESSAGE_PANEL_TITLE = 'System message';
export const SYSTEM_MESSAGE_PANEL_TEXT = {
	ADD: 'Add a system message',
	EDIT: 'Edit the system message'
} as const;

/** The cards whose last thing is a row with a surface of its own. */
export const CHAT_SIDE_PANEL_ROW_ENDED_PANELS: ReadonlySet<ChatSidePanel> = new Set([
	ChatSidePanel.MCP_SERVERS,
	ChatSidePanel.ENVIRONMENT,
	ChatSidePanel.SYSTEM_MESSAGE
]);

/** What each of the side panel's cards is called. */
export const CHAT_SIDE_PANEL_TITLES: Record<ChatSidePanel, string> = {
	[ChatSidePanel.BACKGROUND_TASKS]: BACKGROUND_TASKS_DIALOG_TITLE,
	[ChatSidePanel.CONTEXT]: CONTEXT_PANEL_TITLE,
	[ChatSidePanel.ENVIRONMENT]: ENVIRONMENT_PANEL_TITLE,
	[ChatSidePanel.MCP_SERVERS]: MCP_SERVERS_PANEL_TITLE,
	[ChatSidePanel.SYSTEM_MESSAGE]: SYSTEM_MESSAGE_PANEL_TITLE
};

/**
 * The cards' default order: a card shown takes its place in it among the ones already there, and
 * the right-click menu lists them so. A card the user moved stays where it was put.
 */
export const CHAT_SIDE_PANEL_DEFAULT_ORDER: ChatSidePanel[] = [
	ChatSidePanel.ENVIRONMENT,
	ChatSidePanel.SYSTEM_MESSAGE,
	ChatSidePanel.CONTEXT,
	ChatSidePanel.BACKGROUND_TASKS,
	ChatSidePanel.MCP_SERVERS
];

/** How long the peek waits after the pointer leaves it, so a brief slip does not close it. */
export const CHAT_SIDE_PANEL_PEEK_LEAVE_MS = 80;

/** What a peeked side panel with no cards offers: the cards it can show. */
export const CHAT_SIDE_PANEL_EMPTY_TEXT = {
	ADD: 'Add a card',
	HINT: 'Cards stay beside the chat. Right-click the panel to show or hide them.'
} as const;

export const CHAT_SIDE_PANEL_MENU_TEXT = {
	HIDE: 'Hide side panel',
	SHOW: 'Show'
} as const;

/**
 * An agent session opened while llama-server runs without `--agent`: it is shown but cannot go
 * on, as its tools are not there. The warning above the form says why and how to go on.
 */
export const SESSION_UNAVAILABLE_TEXT = {
	DESCRIPTION:
		'It was started in agent mode, which llama-server is not running in now. Restart it with --agent to go on with it, or start a chat.',
	TITLE: 'This session is read-only'
} as const;

/** How faint the messages of such a session are: read-only, and still easy to read. */
export const SESSION_UNAVAILABLE_MESSAGES_OPACITY = 0.65;

/** The phone's session drawer: the side panel's cards, opened from the keys in the screen's corner. */
export const SESSION_DRAWER_TEXT = {
	APPROVALS: 'Approvals',
	CONTEXT_DESCRIPTION: 'Context window usage of the model the chat runs',
	DESCRIPTION:
		'What the session works with: its environment, MCP servers, system message and context',
	MCP_SERVERS_DESCRIPTION: 'Add, set up and remove the MCP servers chats can use',
	TITLE: 'Session'
} as const;
