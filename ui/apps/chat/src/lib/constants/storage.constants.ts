/**
 * Storage-related constants (localStorage, IndexedDB).
 *
 * Centralized to ensure consistency across the app and simplify future
 * name changes.
 */

/** Name prefix for all localStorage keys */
export const STORAGE_APP_NAME = 'LlamaUi';

/** Deprecated localStorage key prefix (old app name) */
export const STORAGE_APP_NAME_DEPRECATED = 'LlamaCppWebui';

/** @deprecated Deprecated IndexedDB name — will be removed after all users have migrated */
export const DB_APP_NAME_DEPRECATED = 'LlamacppWebui';

export const TOOL_PERMISSION_MODE_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.toolPermissionMode`;
export const ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.alwaysAllowedTools`;

/** The agent servers added by pairing link, each with the token it gave */
export const AGENT_WORKSPACE_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.agentWorkspace`;
export const AGENT_SERVERS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.agentServers`;
/** The added agent server the app talks to; unset for the app's own server */
export const ACTIVE_AGENT_SERVER_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.activeAgentServer`;
/** The name of the app's own server's computer, as it last gave it */
export const HOME_COMPUTER_NAME_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.homeComputerName`;
export const AGENT_INTRO_SEEN_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.agentIntroSeen`;

export const CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatCanvasSplit`;

/** The cards of the new-chat screen's side panel. */
export const CHAT_SIDE_PANEL_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanel`;
export const CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelWidth`;
/** The side panel's cards of each conversation, by its id. */
export const CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelLayouts`;
/** The conversations whose side panel is closed, its cards kept for when it opens again. */
export const CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelClosed`;
export const CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelCollapsed`;

export const CONFIG_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.config`;
export const DISABLED_TOOLS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.disabledTools`;

/** Disabled tools keyed by stable selection identity, no migration from the name based key */
export const DISABLED_TOOL_KEYS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.disabledToolKeys`;

/** Default disabled tool categories, seeded into newly created conversations */
export const DISABLED_TOOL_CATEGORIES_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.disabledToolCategories`;

/** Each MCP server's OAuth client and tokens, apart from the settings so they never travel with an export */
export const MCP_OAUTH_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.mcpOAuth`;
export const FAVORITE_MODELS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.favoriteModels`;

/** Open state the user set for a model list section or one of its families, by id. */
export const MODEL_GROUP_OPEN_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.modelGroupOpen`;

/** Recently used model ids, most recent first, backend-qualified. */
export const RECENT_MODELS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.recentModels`;

/** Model ids kept out of the selector, backend-qualified. */
export const HIDDEN_MODELS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.hiddenModels`;
export const REASONING_EFFORT_DEFAULT_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.reasoningEffortDefault`;
/** Sidebar conversation sections the user folded. */
/** Order the user gave the sidebar's sections by dragging their headings. */
export const SIDEBAR_SECTION_ORDER_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarSectionOrder`;
export const SIDEBAR_COLLAPSED_SECTIONS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarCollapsedSections`;
export const CONVERSATION_TABS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.conversationTabs`;
/** The agent UI's tabs: kept apart from the chat UI's, as each prunes them against its own list. */
export const SESSION_TABS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sessionTabs`;
export const SIDEBAR_EXPANDED_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarExpanded`;
export const SIDEBAR_WIDTH_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarWidth`;
export const USER_OVERRIDES_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.userOverrides`;
export const DISMISSED_RECOMMENDED_MCP_SERVERS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.dismissedRecommendedMcpServers`;
export const DISMISSED_MCP_STDIO_HOW_TO_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.dismissedMcpStdioHowTo`;

/** Key prefix for per-conversation resumable stream state, conversationId is appended */
export const STREAM_RESUME_LOCALSTORAGE_KEY_PREFIX = `${STORAGE_APP_NAME}.streamResume.`;

// Deprecated old key names (kept for backward compat while users migrate)
/** @deprecated Use {@link ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY} instead */
const DEPRECATED_ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME_DEPRECATED}.alwaysAllowedTools`;
/** @deprecated Use {@link CONFIG_LOCALSTORAGE_KEY} instead */
const DEPRECATED_CONFIG_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME_DEPRECATED}.config`;
/** @deprecated Use {@link DISABLED_TOOLS_LOCALSTORAGE_KEY} instead */
const DEPRECATED_DISABLED_TOOLS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME_DEPRECATED}.disabledTools`;
/** @deprecated Use {@link FAVORITE_MODELS_LOCALSTORAGE_KEY} instead */
const DEPRECATED_FAVORITE_MODELS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME_DEPRECATED}.favoriteModels`;
/** @deprecated Use {@link USER_OVERRIDES_LOCALSTORAGE_KEY} instead */
const DEPRECATED_USER_OVERRIDES_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME_DEPRECATED}.userOverrides`;

/** Maps new keys to their deprecated fallback keys */
export const NEW_TO_DEPRECATED_MAP: Record<string, string> = {
	[ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY]: DEPRECATED_ALWAYS_ALLOWED_TOOLS_LOCALSTORAGE_KEY,
	[CONFIG_LOCALSTORAGE_KEY]: DEPRECATED_CONFIG_LOCALSTORAGE_KEY,
	[DISABLED_TOOLS_LOCALSTORAGE_KEY]: DEPRECATED_DISABLED_TOOLS_LOCALSTORAGE_KEY,
	[FAVORITE_MODELS_LOCALSTORAGE_KEY]: DEPRECATED_FAVORITE_MODELS_LOCALSTORAGE_KEY,
	[USER_OVERRIDES_LOCALSTORAGE_KEY]: DEPRECATED_USER_OVERRIDES_LOCALSTORAGE_KEY
};

/** How long after a setting changes llama-server's ui.json is written, so a slider's drag is one write */
export const SETTINGS_FILE_DEBOUNCE_MS = 500;
/** The tools switched off in each session of a server-side agent: the server keeps no such choice. */
export const SERVER_SESSION_TOOLS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.serverSessionTools`;
/** The sessions each environment last listed, by its address: they show while it does not answer. */
export const ENVIRONMENT_SESSIONS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.environmentSessions`;
/** The database of the sessions' messages as this browser last showed them. */
export const SESSION_TRANSCRIPTS_IDXDB_NAME = `${STORAGE_APP_NAME}SessionTranscripts`;
export const SESSION_TRANSCRIPTS_IDXDB_STORES = { transcripts: 'id' };
