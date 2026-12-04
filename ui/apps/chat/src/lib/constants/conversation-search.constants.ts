/**
 * Search dialog constants: how many results each section keeps and how long typing settles
 * before the slower searches (message content, Hugging Face) run.
 */

/** Recent chats kept before typing; the section caps what it shows, so the rest wait behind it. */
export const CONVERSATION_SEARCH_RECENT_LIMIT = 12;

/**
 * Results a category shows while the others sit beside it. The rest wait behind "Show more", which
 * leaves room for them: a category on its own lists every result it has.
 */
export const CONVERSATION_SEARCH_SECTION_LIMIT = 4;

/** Title matches kept while typing; the rest stays reachable by typing more. */
export const CONVERSATION_SEARCH_MATCH_LIMIT = 50;

/** Chats matched by their messages; the scan stops once this many are found, newest first. */
export const CONVERSATION_SEARCH_CONTENT_LIMIT = 20;

/** Pause after typing before the messages are scanned. */
export const CONVERSATION_SEARCH_CONTENT_DEBOUNCE_MS = 150;

/** Characters kept before the match in a snippet. */
export const CONVERSATION_SEARCH_SNIPPET_LEAD = 24;

/** Snippet length, the match included. */
export const CONVERSATION_SEARCH_SNIPPET_MAX_CHARS = 120;

/** What the X of the search does: back from a picked repo to the results, or out of the search. */
export const SEARCH_CLOSE_TEXT = { BACK: 'Back to results', CLOSE: 'Close search' } as const;

/** A phone's search sheet: its title, and what it is for, read out to a screen reader. */
export const SEARCH_SHEET_TEXT = {
	DESCRIPTION: 'Search your chats, MCP servers and models',
	TITLE: 'Search'
} as const;

/** The search's sections that list models of Hugging Face. */
export const SEARCH_SECTION_IDS = { HUB: 'hub', SUGGESTED: 'suggested' } as const;

/**
 * Typed before a query, it keeps the search to the models on Hugging Face; the field shows it
 * before a picked repo's name.
 */
export const SEARCH_HUB_FILTER_PREFIX = 'hf:';

/** The sections that filter leaves. */
export const SEARCH_HUB_SECTION_IDS: readonly string[] = Object.values(SEARCH_SECTION_IDS);

/** What an MCP server's result says of its switch for this conversation. */
export const SEARCH_MCP_SERVER_STATE_TEXT = { OFF: 'Off', ON: 'On' } as const;

/** Hugging Face matches kept: Discover lists the rest. */
export const CONVERSATION_SEARCH_HUB_LIMIT = 8;

/** Pause after typing before Hugging Face is asked, as long as the Discover search waits. */
export const CONVERSATION_SEARCH_HUB_DEBOUNCE_MS = 300;
