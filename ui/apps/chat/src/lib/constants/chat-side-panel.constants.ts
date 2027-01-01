import { BACKGROUND_TASKS_DIALOG_TITLE } from '#lib/constants/background-tasks.constants.ts';
import { ENVIRONMENT_PANEL_TITLE } from '#lib/constants/environment.constants.ts';
import { ChatSidePanel } from '#lib/enums/index.ts';

/** The Context card's name, on the card and in the side panel's menu. */
export const CONTEXT_PANEL_TITLE = 'Context';

/** The System message card: the session's system message, read only. */
export const SYSTEM_MESSAGE_PANEL_TITLE = 'System message';

/** A switch in a dense row, and one sized for a finger. */
export const SWITCH_SIZE = { DENSE: 'sm', TOUCH: 'lg' } as const;

/** The cards whose last thing is a row with a surface of its own. */
export const CHAT_SIDE_PANEL_ROW_ENDED_PANELS: ReadonlySet<ChatSidePanel> = new Set([
	ChatSidePanel.ENVIRONMENT,
	ChatSidePanel.SYSTEM_MESSAGE
]);

export const CHAT_SIDE_PANEL_TITLES: Record<ChatSidePanel, string> = {
	[ChatSidePanel.BACKGROUND_TASKS]: BACKGROUND_TASKS_DIALOG_TITLE,
	[ChatSidePanel.CONTEXT]: CONTEXT_PANEL_TITLE,
	[ChatSidePanel.ENVIRONMENT]: ENVIRONMENT_PANEL_TITLE,
	[ChatSidePanel.SYSTEM_MESSAGE]: SYSTEM_MESSAGE_PANEL_TITLE
};

/** A card that is shown again goes to its place in this order; a card the user moved stays where it was put. */
export const CHAT_SIDE_PANEL_DEFAULT_ORDER: ChatSidePanel[] = [
	ChatSidePanel.ENVIRONMENT,
	ChatSidePanel.SYSTEM_MESSAGE,
	ChatSidePanel.CONTEXT,
	ChatSidePanel.BACKGROUND_TASKS
];

/** The narrowest window that has room for the chat screen's side panel beside the chat. */
export const CHAT_SIDE_PANEL_MIN_VIEWPORT_PX = 1024;
/** The side panel's default width, the sidebar's own. */
export const CHAT_SIDE_PANEL_DEFAULT_WIDTH = '20rem';
/** The side panel sliding in and out, and its peek fading. */
export const CHAT_SIDE_PANEL_SLIDE_MS = 200;
/** Rest time in the hidden panel's area before it peeks, so a pointer that only passes through does not open it. */
export const CHAT_SIDE_PANEL_PEEK_DELAY_MS = 250;
/** How long the peek waits after the pointer leaves it, so a brief slip does not close it. */
export const CHAT_SIDE_PANEL_PEEK_LEAVE_MS = 80;
/** A hidden sidebar peeks from its full width while the free space beside the chat is at least this many sidebar widths. */
export const SIDEBAR_PEEK_FULL_AREA_WIDTHS = 2;
/** With less free space than one sidebar width, only this strip along the screen edge peeks the sidebar. */
export const SIDEBAR_PEEK_EDGE_PX = 24;
/** Marks an element in a hidden sidebar's area (the tab bar) over which no sidebar peeks. */
export const SIDEBAR_PEEK_BLOCK_ATTRIBUTE = 'data-sidebar-peek-block';
/** The quiet margin above and under such an element: a pointer that leaves the tab bar toward a corner is not at rest. */
export const SIDEBAR_PEEK_BLOCK_MARGIN_PX = 40;
/** A side panel card easing to its content's new height (rows coming or going, another conversation's). */
export const CHAT_SIDE_PANEL_CARD_RESIZE_MS = 200;
export const CHAT_SIDE_PANEL_CARD_RESIZE_EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** What a peeked side panel with no cards offers: the cards it can show. */
export const CHAT_SIDE_PANEL_EMPTY_TEXT = {
	ADD: 'Add a card',
	HINT: 'Cards stay beside the chat. Right-click the panel to show or hide them.'
} as const;

export const CHAT_SIDE_PANEL_MENU_TEXT = {
	HIDE: 'Hide side panel',
	SHOW: 'Show'
} as const;

export const CHAT_SIDE_PANEL_TEXT = {
	LABEL: 'Side panel',
	REORDER: 'Reorder',
	REORDER_HINT: 'Drag to reorder',
	RESIZE_HINT: 'Drag to resize, double-click to reset'
} as const;
