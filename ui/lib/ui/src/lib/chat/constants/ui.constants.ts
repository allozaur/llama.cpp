import { LIBRARY_ICON, MODEL_ICON } from './icons.constants';
import {
	SHORTCUT_MODELS,
	SHORTCUT_NEW_CHAT,
	SHORTCUT_SEARCH,
	SHORTCUT_SETTINGS
} from './keyboard-shortcuts.constants';
import { ROUTES } from './routes.constants';
import { UI_DATA_ATTRS as LIB_UI_DATA_ATTRS } from '@ggml-org/llama-ui/constants';
import Plus from '@lucide/svelte/icons/plus';
import Search from '@lucide/svelte/icons/search';
import Settings from '@lucide/svelte/icons/settings';
import McpLogo from '#lib/chat/components/app/misc/McpLogo.svelte';
import { SidebarAction, TitlebarLayout, ToolSource } from '#lib/chat/enums/index.ts';
import type { DesktopIconStripItem } from '#lib/chat/types/index.ts';

export { COLLAPSIBLE_TRANSITION_MS } from '@ggml-org/llama-ui/constants';

/** Delay before a copied affordance resets from its check to the copy icon. */
export const COPY_FEEDBACK_RESET_MS = 1500;

/**
 * Parts of a message where right-click keeps the browser's own menu (open or
 * copy a link, save an image, copy code or a field), not the message actions.
 */
export const NATIVE_CONTEXT_MENU_SELECTOR =
	'a, img, video, audio, pre, code, input, textarea, [contenteditable="true"]';

/**
 * Open overlays that take Escape themselves, so what is under them leaves the key alone.
 * Not tooltips and hover cards, which only close on it.
 */
export const OPEN_OVERLAY_SELECTOR = [
	'[role="dialog"][data-state="open"]',
	'[role="alertdialog"][data-state="open"]',
	'[role="menu"][data-state="open"]',
	'[role="listbox"][data-state="open"]',
	'[data-slot="popover-content"][data-state="open"]'
].join(', ');

/**
 * A sidebar section under a dragged chat, or one being moved: the faint tint
 * of the sidebar's resize handle, edged like the handle while it is dragged.
 */
export const SIDEBAR_DRAG_HIGHLIGHT_CLASS = 'bg-foreground/6 ring-1 ring-foreground/15 ring-inset';

/**
 * Chats a sidebar section shows before its "Show more" row. The section of the chats in no
 * group shows more of them where the sidebar has room left under it.
 */
export const SIDEBAR_SECTION_PREVIEW_COUNT = 6;

/** How long the pointer rests on a sidebar session before its miniature opens beside it. */
export const SESSION_PREVIEW_OPEN_DELAY_MS = 500;

/** The latest messages a session's miniature shows, of its current branch. */
export const SESSION_PREVIEW_MESSAGE_LIMIT = 24;

/** How much smaller than in the chat a session's miniature draws its messages. */
export const SESSION_PREVIEW_ZOOM = 0.5;

/** How long "Show more" takes to uncover a section's rows, and "Show less" to cover them. */
export const SIDEBAR_SECTION_REVEAL_MS = 200;
export const SIDEBAR_SECTION_REVEAL_EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** The element the sidebar's conversations scroll in. */
export const SIDEBAR_LIST_SCROLLER_ATTRIBUTE = 'data-sidebar-list-scroller';

/** Marks what the sidebar opens beside itself (a session's miniature): a peeked sidebar stays while the pointer is on it. */
export const SIDEBAR_PEEK_HOLD_ATTRIBUTE = 'data-sidebar-peek-hold';

/** A section's slot in the list, holding the section's id. */
export const SIDEBAR_SECTION_SLOT_ATTRIBUTE = 'data-sidebar-slot';

/** A section's rows, without its "Show more" row. */
export const SIDEBAR_SECTION_ROWS_ATTRIBUTE = 'data-sidebar-section-rows';

/** A section's "Show more" row. */
export const SIDEBAR_SHOW_MORE_ATTRIBUTE = 'data-sidebar-show-more';

/**
 * A "Show more" row with rows running on under it: the section that fills the sidebar ends
 * in one, over the row its room cuts short. It has room below it and a fade above (see app.css).
 */
export const SIDEBAR_SHOW_MORE_OVER_ROWS_CLASS = 'sidebar-show-more sticky bottom-0 z-10 md:pb-2';

/**
 * The "Show less" row of an opened section stays at the bottom of the sidebar while the section
 * scrolls under it. A phone's list ends a gap (--sidebar-list-end-gap) above the floating keys
 * (--sidebar-keys-height): there the row's surface also fills the room under it to the screen's
 * foot, so no row shows through behind the keys. Any other "Show more" is a plain row.
 */
export const SIDEBAR_SHOW_MORE_ROW_CLASS = `${SIDEBAR_SHOW_MORE_OVER_ROWS_CLASS} max-md:after:pointer-events-none max-md:after:absolute max-md:after:inset-x-0 max-md:after:top-full max-md:after:h-[calc(var(--sidebar-keys-height)+var(--sidebar-list-end-gap))] max-md:after:bg-(--sidebar-surface) max-md:after:content-['']`;

/**
 * How far a sidebar row's content sits from the row's edges. The section headings and the "Show
 * more" rows keep to it, so they start on one line with the rows.
 */
export const SIDEBAR_ROW_INSET_CLASS = 'px-2 max-md:px-3.5';

/**
 * A sidebar row's corners, the same for an action (New chat, Search, Settings, Models), a chat and
 * "Show more": the row radius of app.css, a phone's rows rounder under a thumb.
 */
export const SIDEBAR_ROW_RADIUS_CLASS = 'rounded-(--surface-row-radius) max-md:rounded-2xl';

/** That inset on the leading side alone, for a heading whose far end holds a menu. */
export const SIDEBAR_ROW_INSET_START_CLASS = 'pl-2 max-md:pl-3.5';

/** Rows a section cut to the sidebar's room has past the ones that fit, to fade out at its end. */
export const SIDEBAR_SECTION_CUT_ROWS = 1;

/** A sidebar section that folds at once, with no height animation: see holdsOpenSession. */
export const SIDEBAR_SECTION_INSTANT_FOLD_CLASS = 'transition-none!';

/** Share of the tallest sidebar row a row is measured at to count as whole, not sliding in or out. */
export const SIDEBAR_ROW_MIN_SHARE = 0.5;

/**
 * Room such a section leaves under its "Show more" row, short of the sidebar's end: opened, it
 * grows into it and on, so the row plainly has somewhere to go.
 */
export const SIDEBAR_SECTION_CUT_MARGIN_PX = 48;

/**
 * Room a phone's sidebar list keeps between its end and the floating keys, so the last group's
 * "Show more" scrolls clear of them and of the fade the list takes under them.
 */
export const SIDEBAR_LIST_END_GAP_PHONE_PX = 24;

/** The same room on a phone, whose list ends above the floating keys: the row sits nearer it. */
export const SIDEBAR_SECTION_CUT_MARGIN_PHONE_PX = 16;

/** Ids of the sidebar's conversation sections, for their folded state. */
export const SIDEBAR_SECTION_IDS = {
	/** Followed by the group id: one section per group. */
	GROUP_PREFIX: 'group:',
	PINNED: 'pinned',
	RECENT: 'recent'
} as const;

/** The section of the chats in no group: the last one, whatever the others are. */
export const SIDEBAR_RECENTS_LABEL = 'Recents';

export const FORK_TREE_DEPTH_PADDING = 8;
export const SYSTEM_MESSAGE_PLACEHOLDER = 'System message';
/** Between a system message and a prompt added to it. */
export const SYSTEM_PROMPT_PART_SEPARATOR = '\n\n';

/** Data attributes for app-level DOM contracts. */
export const UI_DATA_ATTRS = {
	...LIB_UI_DATA_ATTRS,
	ACTIVE: 'data-active',
	ACTIVE_TAB: 'data-active-tab',
	/** On every item of an attachments list. */
	ATTACHMENT: 'data-attachment',
	/** On <html> while the main chat form is expanded (a full-screen sheet on a phone). */
	CHAT_FORM_SHEET: 'data-chat-form-sheet',
	CONVERSATION_ROW: 'data-conversation-row',
	/** On the mention and the attachment being pointed at, while `MENTION_FOCUS` is set. */
	MENTION_ACTIVE: 'data-mention-active',
	/** On the chat form's card while a mention or the attachment it added is hovered. */
	MENTION_FOCUS: 'data-mention-focus',
	/** The file path of a mention badge, and of the attachment a mention added. */
	MENTION_PATH: 'data-mention-path',
	PICKER_INDEX: 'data-picker-index',
	RESULT_INDEX: 'data-result-index',
	THUMBNAIL_INDEX: 'data-thumbnail-index'
} as const;

// the Llama icon as a glyph of the app's font, as tall as its capitals
export const LLAMA_ICON_GLYPH = '\uE000';

export const TOOL_GROUP_LABELS = {
	[ToolSource.BROWSER]: 'Browser',
	[ToolSource.CUSTOM]: 'JSON Schema',
	[ToolSource.HARNESS]: 'Agent',
	// the machine llama-server runs on, which may not be the one in front of you
	[ToolSource.SERVER]: 'Computer'
} as const;

export const TOOL_SERVER_LABELS = {
	[ToolSource.BROWSER]: 'Browser Tools',
	[ToolSource.CUSTOM]: 'Custom Tools',
	[ToolSource.HARNESS]: 'Agent Tools',
	[ToolSource.SERVER]: 'Server Tools'
} as const;

export const TOOLTIP_DELAY_DURATION = 500;

/**
 * Statistics units labels
 */
export const STATS_UNITS = {
	TOKENS_PER_SECOND: 'tk/s'
} as const;

export const DEFAULT_MOBILE_BREAKPOINT = 768;

/** Model rows mounted before the list scrolls; a local catalog can hold hundreds. */
export const MODEL_ROW_WINDOW = 50;

/** Models of one family shown before the rest fold behind a "show more" row. */
export const FAMILY_ROW_WINDOW = 6;

/** Recently used models kept per browser, most recent first. */
export const RECENT_MODEL_LIMIT = 20;

export const ICON_STRIP_TRANSITION_DURATION = 150;

/** Collapsed desktop sidebar strip width, matching its `md:w-12`. */
export const SIDEBAR_COLLAPSED_WIDTH = '3rem';
/** The settings dialog's width with its menu and without, which other wide dialogs match. */
export const SETTINGS_DIALOG_MAX_WIDTH = {
	WITH_MENU: 'md:max-w-236!',
	WITHOUT_MENU: 'md:max-w-176!'
} as const;
/**
 * The expanded desktop sidebar's width until its edge is dragged, and the chat screen's side panel's
 * too; `--sidebar-width` and `--chat-side-panel-width` in app.css say the same.
 */
export const SIDEBAR_DEFAULT_WIDTH = '20rem';
/** Bounds either of them can be dragged between. */
export const SIDEBAR_MIN_WIDTH = '18rem';
export const SIDEBAR_MAX_WIDTH = '32rem';
/** The desktop sidebar's inset from the top: up under the window buttons in a native window,
 *  below Chrome's title bar strip, and closer under a browser's own title bar. */
export const SIDEBAR_TOP_INSET: Record<TitlebarLayout, string> = {
	[TitlebarLayout.BROWSER]: '0.25rem',
	[TitlebarLayout.CHROME_OVERLAY]: 'calc(var(--titlebar-area-height) + 0.5rem)',
	[TitlebarLayout.NATIVE_OVERLAY]: '0.5rem',
	[TitlebarLayout.NONE]: 'var(--sidebar-inset)'
};
/** How far past the title bar's sidebar toggle, in px, the pointer still shows it while the
 *  sidebar is closed: across from it and down below the title bar, around the window buttons. */
export const TITLEBAR_CORNER_REACH = { x: 24, y: 32 } as const;
/**
 * The chat column (the messages and the chat form) is as wide as `--chat-column-width` in app.css
 * until either of its edges is dragged: down to this, and up to the room between the sidebar and
 * the side panel.
 */
export const CHAT_COLUMN_MIN_WIDTH = '32rem';
/** Dragging the sidebar edge narrower than this snaps it to the pointer; letting go hides it. */
export const SIDEBAR_COLLAPSE_WIDTH = '9rem';
/** How far past its min or max width a drag can stretch the sidebar before it resists fully. */
export const SIDEBAR_OVERSTRETCH_PX = 80;
/** Spring-back duration when a drag ends outside the width bounds. */
export const SIDEBAR_SETTLE_MS = 300;
/** Duration of the sidebar's open and close slide, matching its `duration-200` transition. */
export const SIDEBAR_TOGGLE_MS = 200;
/** The sidebar's contents fading out while a phone's full-screen search covers them, and back in. */
export const SIDEBAR_CONTENT_FADE_MS = 200;

/** Phone sidebar reveal: the page slides aside by this share of the screen, up to the max width. */
export const SIDEBAR_REVEAL_RATIO = 0.8;
export const SIDEBAR_REVEAL_MAX_WIDTH = '20rem';
/** Duration of the phone sidebar reveal, matching the page's `duration-300` slide. */
export const SIDEBAR_REVEAL_MS = 300;
/** Wait after a tap in the phone sidebar closes it, before the tap's page or dialog appears. */
export const SIDEBAR_REVEAL_ACTION_DELAY_MS = 180;
/**
 * How long a phone's sidebar waits, at most, for the session a tap opened to draw its messages
 * before it slides shut over it.
 */
export const SIDEBAR_REVEAL_DRAWN_WAIT_MAX_MS = 600;
/**
 * On the document while the installed iOS app's page is slid aside for the sidebar: what a
 * session opened meanwhile shows waits with its fade (see ChatMessages).
 */
export const PAGE_SETTLING_ATTRIBUTE = 'data-page-settling';
/** A swipe that starts this close to the left edge can open the phone sidebar. */
export const SIDEBAR_REVEAL_EDGE_PX = 24;
/** Movement before a reveal swipe locks to a horizontal drag. */
export const SIDEBAR_REVEAL_SLOP_PX = 8;
/** A rightward swipe this long from anywhere on the page opens the phone sidebar too. */
export const SIDEBAR_REVEAL_SWIPE_PX = 16;
/** Share of the reveal a drag must cover to open or close the phone sidebar when let go slowly. */
export const SIDEBAR_REVEAL_COMMIT_RATIO = 0.3;
/** Release speed past which a drag opens or closes the phone sidebar the way it was heading. */
export const SIDEBAR_REVEAL_FLING_PX_PER_MS = 0.3;

/** Hold time before a phone conversation row opens its action menu. */
export const ROW_LONG_PRESS_MS = 450;
/** Drift that cancels a row hold, so scrolling still works. */
export const ROW_LONG_PRESS_SLOP_PX = 8;
/**
 * How long a finger rests on a row before the row shows the press: a quick tap opens the row
 * without a flash of it, as a native list's does, and only a hold sinks it.
 */
export const ROW_PRESS_FEEDBACK_DELAY_MS = 120;
/** How long a held row takes to sink: from when it shows the press until the hold fires. */
export const ROW_PRESS_SINK_MS = ROW_LONG_PRESS_MS - ROW_PRESS_FEEDBACK_DELAY_MS;

/** Max height for tool-result code blocks (json / source / diff / streaming code). */
export const MAX_HEIGHT_CODE_BLOCK = '22rem';

/**
 * The sidebar's actions, all at its top: a new chat and a search, then the app around the chats -
 * what is kept for them, the models, the MCP servers while Enable MCP is on, and the settings, each
 * but the Library waiting behind its own setting.
 */
export const SIDEBAR_ACTIONS_ITEMS: DesktopIconStripItem[] = [
	{
		action: SidebarAction.NEW_CHAT,
		icon: Plus,
		keys: SHORTCUT_NEW_CHAT,
		tooltip: 'New'
	},
	{ action: SidebarAction.SEARCH, icon: Search, keys: SHORTCUT_SEARCH, tooltip: 'Search' },
	{
		action: SidebarAction.LIBRARY,
		activeRouteId: ROUTES.LIBRARY,
		icon: LIBRARY_ICON,
		tooltip: 'Library'
	},
	{
		action: SidebarAction.MANAGE_MODELS,
		activeRouteId: ROUTES.MODELS,
		icon: MODEL_ICON,
		keys: SHORTCUT_MODELS,
		tooltip: 'Models'
	},
	{
		action: SidebarAction.MCP_SERVERS,
		icon: McpLogo,
		tooltip: 'MCP'
	},
	{
		action: SidebarAction.SETTINGS,
		activeRouteId: ROUTES.SETTINGS,
		icon: Settings,
		keys: SHORTCUT_SETTINGS,
		tooltip: 'Settings'
	}
];

/** A light haptic tap's length where the browser vibrates (Android): a click, not a buzz. */
export const HAPTIC_TAP_MS = 8;

/**
 * A switch's size where it sits in a dense row (a side panel card, an MCP server card) and where a
 * finger works it: a phone draws those same rows in its sheets, where switches are touch-sized.
 */
export const SWITCH_SIZE = { DENSE: 'sm', TOUCH: 'lg' } as const;
