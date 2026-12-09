export const INITIAL_FILE_SIZE = 0;
export const PROMPT_CONTENT_SEPARATOR = '\n\n';
export const CLIPBOARD_CONTENT_QUOTE_PREFIX = '"';
export const PROMPT_TRIGGER_PREFIX = '/';
/** The slash command that sets the working directory, typed as `/cwd <path>`. */
export const CWD_COMMAND_NAME = 'cwd';
/** A command's name after the `/`: letters, digits and dashes (`system-message`). */
export const COMMAND_NAME_REGEX = /^[\w-]*$/;
/** Where a working directory is typed, anywhere in the input: `/cwd <path>`. */
export const CWD_COMMAND_PREFIX = `${PROMPT_TRIGGER_PREFIX}${CWD_COMMAND_NAME} `;
/**
 * The gap between the chat form's card and what opens against it: the tools panel, the
 * pickers, and the menus of the keys inside the card.
 */
export const CHAT_FORM_PANEL_GAP_PX = 8;
/**
 * The command picker fits its suggestions: as wide as the longest one, between a floor
 * that keeps short lists readable and a cap no wider than the form.
 */
export const CHAT_FORM_PICKER_WIDTH_CLASS =
	'w-max min-w-64 max-w-[min(36rem,var(--bits-popover-anchor-width))]';
/**
 * The `@` mention picker keeps one width, so the list does not resize as the results change
 * with every keystroke. The folder picker is wider: it fills the chat form it sits under.
 */
export const CHAT_FORM_PATH_PICKER_WIDTH_CLASS = 'w-[min(36rem,var(--bits-popover-anchor-width))]';
export const NEW_CHAT_DRAFT_KEY = '__new_chat__';
/** What a markdown link's target ends with: `[name](target)`. */
export const MARKDOWN_LINK_TARGET_END = ')';
/** The toast when a file picked with an `@` mention cannot be read from the server. */
export const MENTION_ATTACH_ERROR = (reason: string) =>
	`Could not attach the mentioned file: ${reason}`;
/**
 * Height of an image or PDF thumbnail attached in the chat form: a thumb to glance at under the
 * text, and tall enough that the page of a PDF still reads as a page rather than a smudge.
 */
export const CHAT_FORM_ATTACHMENT_IMAGE_HEIGHT_CLASS = 'h-16';
/** Below this text height (a line and change) the main chat form keeps to one row. */
export const CHAT_FORM_SINGLE_ROW_MAX_TEXT_LINES = 1.5;

/**
 * How far the chat form floats above the bottom of the screen: a phone browser's toolbar is
 * already a margin below it (iOS Safari's most of all), and the installed app keeps it clear
 * of the home indicator, in line with the bottom corner action.
 */
export const CHAT_FORM_BOTTOM_OFFSET = {
	desktop: '1rem',
	installedApp: '1.5rem',
	iosSafari: '0.5rem',
	phoneBrowser: '0.75rem'
} as const;

/**
 * The chat form moving between its centered (new chat) and bottom positions:
 * it fades out drifting toward where it goes, then fades back in where it
 * lands, instead of sliding across the column. The exit uses a gentler curve
 * so the form stays visible while it travels; the entry settles quickly.
 */
export const CHAT_FORM_MOVE_OUT_MS = 100;
export const CHAT_FORM_MOVE_IN_MS = 180;
// opening a chat moves the form to the bottom: quicker, so the chat is
// there right away
export const CHAT_FORM_MOVE_TO_BOTTOM_OUT_MS = 90;
export const CHAT_FORM_MOVE_TO_BOTTOM_IN_MS = 160;
/**
 * The pause, out of sight, between the form leaving one place and coming back at the other (the
 * new-chat screen's middle, a chat's bottom): the layout settles in it (the side panel comes or goes).
 */
export const CHAT_FORM_MOVE_PAUSE_MS = 80;
/** How long a change of the page's width waits for the chat form to move before it goes ahead. */
export const CHAT_FORM_MOVE_WAIT_MAX_MS = 400;
export const CHAT_FORM_MOVE_SHIFT_PX = 10;
/** Share of the exit by which the form is gone: it vanishes just before the end of its drift. */
export const CHAT_FORM_MOVE_OUT_FADE_END = 0.8;
export const CHAT_FORM_MOVE_OUT_EASING = 'cubic-bezier(0.33, 1, 0.68, 1)';
export const CHAT_FORM_MOVE_IN_EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';

/**
 * The new-chat greeting fades in as the form settles: it starts
 * halfway through the form's fade-in so both read as one motion.
 */
export const CHAT_GREETING_ENTER_DELAY_MS = CHAT_FORM_MOVE_IN_MS / 2;
/** A chat's messages come the same way: a beat after the form at the bottom, as one motion. */
export const CHAT_MESSAGES_ENTER_DELAY_MS = CHAT_GREETING_ENTER_DELAY_MS;

/**
 * The main chat form growing into its expanded editor and back (the
 * `duration-400` of its height and position transitions). After a collapse
 * the greeting waits for it, so it fades in over a form that has settled.
 */
export const CHAT_FORM_RESIZE_MS = 400;

/**
 * On a phone the expanded form is a full-screen sheet, which moves more slowly
 * (see useChatFormExpansion).
 */
export const CHAT_FORM_SHEET_MS = 500;

/**
 * An ease-out without overshoot, for moves that must land exactly: the phone
 * sheet, and the new chat's form, whose top edge an overshoot would lift.
 */
export const CHAT_FORM_EASE_OUT = 'cubic-bezier(0.32, 0.72, 0, 1)';

/** The model and its gauge fading out of one place, in the form or under it, before they move. */
export const CHAT_FORM_CONTROLS_FADE_MS = 200;

/** How far a finger may move between down and up for a tap outside a phone's form to rest it. */
export const CHAT_FORM_OUTSIDE_TAP_SLOP_PX = 10;

/**
 * What is drawn outside the chat form but belongs to what it opened: a tap in a drawer, a dialog
 * or a menu is not a tap outside the form.
 */
export const CHAT_FORM_OVERLAY_SELECTOR =
	'[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot$="-overlay"]';

/** The room under the form opening for the agent controls, or closing after them. */
export const CHAT_FORM_CONTROLS_GROW_MS = 320;

/** A whole swap: the fade out of one place, the room changing, the fade in of the other. */
export const CHAT_FORM_CONTROLS_SWAP_MS =
	CHAT_FORM_CONTROLS_FADE_MS * 2 + CHAT_FORM_CONTROLS_GROW_MS;

/** How long the UI waits, once the server's new tools and models are in, before it changes. */
export const CHAT_FORM_CONTROLS_SETTLE_MS = 400;

/** A standard ease with no overshoot, so nothing bounces as the form moves. */
export const CHAT_FORM_CONTROLS_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';

/**
 * The row under the form: its controls' 24px under a 6px gap from the card, and 4px beneath them,
 * fixed so the card's place is known on the first frame rather than once the controls load.
 */
export const CHAT_FORM_ROW_HEIGHT_PX = 34;

/** The room under the form with no agent controls in it: the form keeps this gap from below. */
export const CHAT_FORM_PLAIN_GAP_PX = 8;

/** How much lower the installed app's form rests on a phone with nothing under it. */
export const CHAT_FORM_INSTALLED_APP_PLAIN_DROP_PX = 12;

/** The phone's corner keys and header stepping aside for the expanded form, and back. */
export const CHAT_FORM_CHROME_FADE_MS = 150;

/** The working directory chip's enter and exit, in two steps: room first, then the fade. */
export const CHAT_FORM_CHIP_TRANSITION_MS = 250;

/** Share of the chip's transition spent on the room; the fade takes the rest. */
export const CHAT_FORM_CHIP_SPLIT = 0.5;

/** The narrowest window that has room for the chat screen's side panel beside the chat. */
export const CHAT_SIDE_PANEL_MIN_VIEWPORT_PX = 1024;
/** How far the grip travels before a press on it becomes a drag. */
export const CHAT_SIDE_PANEL_DRAG_THRESHOLD_PX = 6;
/** The side panel sliding in and out, and a popover dropped short of it gliding back. */
export const CHAT_SIDE_PANEL_SLIDE_MS = 200;
/**
 * How long the pointer rests in a hidden sidebar's area (the part of the screen it covers when
 * open) before it peeks: long enough that passing through on the way elsewhere does not open it.
 */
export const CHAT_SIDE_PANEL_PEEK_DELAY_MS = 250;
/**
 * A hidden sidebar peeks from its full width while the free space beside the chat is at least this
 * many sidebar widths; with less, from that share of what is free, narrowing as the window does.
 */
export const SIDEBAR_PEEK_FULL_AREA_WIDTHS = 2;
/**
 * How long a hover does not peek the hidden sidebar after it was used and left (a chat opened
 * from it, a dialog): the pointer is still where it was, and the sidebar stays out of the way.
 */
export const SIDEBAR_PEEK_QUIET_MS = 500;
/**
 * Marks what keeps the pointer for itself inside a hidden sidebar's area (the tab bar): over it
 * the pointer is on its way to a tab, not resting at the edge, and no sidebar peeks.
 */
export const SIDEBAR_PEEK_BLOCK_ATTRIBUTE = 'data-sidebar-peek-block';
/**
 * How far above and under such an element a hidden sidebar's area stays quiet too: a pointer
 * that leaves the tab bar toward a screen corner has not come to rest at the edge.
 */
export const SIDEBAR_PEEK_BLOCK_MARGIN_PX = 40;
/**
 * The side panel's cards fading out and back in with the chat form when the route changes: out as
 * quickly as the form leaves its place, in as the form comes back at the other.
 */
export const CHAT_SIDE_PANEL_ROUTE_FADE_OUT_MS = CHAT_FORM_MOVE_OUT_MS;
export const CHAT_SIDE_PANEL_ROUTE_FADE_IN_MS = CHAT_FORM_MOVE_IN_MS;
/** The cards come last, all together: a beat after the messages, which come a beat after the form. */
export const CHAT_SIDE_PANEL_ROUTE_FADE_IN_DELAY_MS = 2 * CHAT_MESSAGES_ENTER_DELAY_MS;
/** A side panel card easing to its content's new height (rows coming or going, another session's). */
export const CHAT_SIDE_PANEL_CARD_RESIZE_MS = 200;
export const CHAT_SIDE_PANEL_CARD_RESIZE_EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** How long a side panel card's ground stays lit, fading, after its trigger under the form is clicked. */
export const CHAT_SIDE_PANEL_FLASH_MS = 900;
/** How long a panel dropped at the side takes to glide from where it was let go into its card's place. */
export const CHAT_SIDE_PANEL_LAND_MS = 320;
/** The glide's curve: quick off the pointer, settling softly into place. */
export const CHAT_SIDE_PANEL_LAND_EASING = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
/** What a grip's panel is drawn in: the popover, dialog or menu it is carried in. */
export const CHAT_SIDE_PANEL_CARRIED_SELECTOR =
	'[data-slot="popover-content"], [data-slot="dropdown-menu-sub-content"], [role="dialog"]';
/** The tint that lights it: the text colour, faint, so it reads in either theme. */
export const CHAT_SIDE_PANEL_FLASH_TINT = 'color-mix(in oklab, currentColor 14%, transparent)';

/** How much higher a phone's resting one-row form sits than the form it opens into. */
export const CHAT_FORM_PHONE_REST_LIFT_PX = 6;

/** A phone's resting one-row form is this much narrower, on each side. */
export const CHAT_FORM_PHONE_REST_INSET_CLASS = 'max-md:mx-2';
