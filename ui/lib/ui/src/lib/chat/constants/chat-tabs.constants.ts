/** Sentinel tab id for the bare `#/` new-chat screen */
export const NEW_CHAT_TAB_ID = 'new-chat';

/** Label shown for the new-chat sentinel tab. */
export const NEW_CHAT_LABEL = 'New chat';

/** Fallback label for conversations without an auto-generated title. */
export const UNNAMED_CHAT_LABEL = 'Chat';

/**
 * Tab bar max width so it stays clear of the sidebar strip. The expanded strip
 * is `--sidebar-width` wide (user resizable) and the collapsed one `md:w-12`,
 * each `--sidebar-inset` from the window's edge; these hold the fully tuned
 * `max-w-[calc(100vw-?)]` classes so the offset has a single source. In the title bar strip it
 * also stops short of the browser's own controls at its right end (`--titlebar-area-end-inset`,
 * 0 elsewhere).
 */
export const CHAT_TABS_MAX_WIDTH = {
	COLLAPSED_SIDEBAR:
		'max-w-[calc(100vw-var(--sidebar-inset)-4.5rem-var(--titlebar-area-end-inset))]',
	EXPANDED_SIDEBAR:
		'max-w-[calc(100vw-var(--sidebar-width)-var(--sidebar-inset)-1.5rem-var(--titlebar-area-end-inset))]'
} as const;

/**
 * The tab bar stands as far under the window's top edge as the sidebar's logo does, so the two
 * read as one row: the sidebar's inset and the rest of the way to the logo's middle.
 */
export const CHAT_TABS_TOP_CLASS = 'pt-[calc(var(--sidebar-inset)+0.3125rem)]';

/** The tab bar's full height, its top padding and its row, which the chat column makes room for. */
/** In the title bar strip, only what of the tab bar's row (h-10) the strip can't hold. */
export const CHAT_TABS_OVERLAY_OFFSET_CLASS =
	'md:[--chat-tabs-height:max(0px,calc(2.5rem-var(--titlebar-area-height)))] md:[--chat-tabs-offset:max(0px,calc(2.5rem-var(--titlebar-area-height)))]';

export const CHAT_TABS_OFFSET_CLASS =
	'md:[--chat-tabs-height:calc(var(--sidebar-inset)+2.8125rem)] md:[--chat-tabs-offset:calc(var(--sidebar-inset)+2.8125rem)]';
