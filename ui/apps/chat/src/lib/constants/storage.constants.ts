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

/** Id of the server the selector and new requests target, restored on page load. */
/* Kept under the name it was first stored under; only the constant was renamed. */
export const ACTIVE_SERVER_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.activeBackend`;

/** Base URLs of the preset servers already added once, so one the user removed stays removed. */
export const PRESET_SERVERS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.presetServers`;

/** Set once a llama-server answered on the page's own origin: that server, on its own port, is then the page's default. */
export const SERVED_BY_LLAMA_SERVER_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.servedByLlamaServer`;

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

/** Model the user picked last, kept across reloads. Stores `{ id, model }`. */
export const SELECTED_MODEL_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.selectedModel`;

/** Recently used model ids, most recent first, server-qualified. */
export const RECENT_MODELS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.recentModels`;

/** Model ids kept out of the selector, server-qualified. */
export const HIDDEN_MODELS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.hiddenModels`;
export const REASONING_EFFORT_DEFAULT_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.reasoningEffortDefault`;
/** The working directory last picked on the new-chat screen, which the next new chat starts in. */
export const NEW_CHAT_CWD_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.newChatCwd`;
/** Sidebar conversation sections the user folded. */
/** Order the user gave the sidebar's sections by dragging their headings. */
export const SIDEBAR_SECTION_ORDER_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarSectionOrder`;
export const SIDEBAR_COLLAPSED_SECTIONS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarCollapsedSections`;
export const SESSION_TABS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sessionTabs`;
export const SIDEBAR_EXPANDED_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarExpanded`;
export const SIDEBAR_WIDTH_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sidebarWidth`;
/** The panels the user docked in the chat screen's side panel. */
export const CHAT_SIDE_PANEL_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanel`;
export const CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelWidth`;
/** The width the user dragged the chat column to. */
export const CHAT_COLUMN_WIDTH_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatColumnWidth`;
/** The side panel's cards of each session, by its id. */
export const CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelLayouts`;
/** The sessions whose side panel is closed, its cards kept for when it opens again. */
export const CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelClosed`;
export const CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.chatSidePanelCollapsed`;
export const USER_OVERRIDES_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.userOverrides`;
/** The load and sampling settings saved per model, in the Models page's configuration pane. */
export const MODEL_OVERRIDES_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.modelOverrides`;
export const DISMISSED_RECOMMENDED_MCP_SERVERS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.dismissedRecommendedMcpServers`;
export const DISMISSED_MCP_STDIO_HOW_TO_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.dismissedMcpStdioHowTo`;

/** Set once the onboarding was finished or dismissed, so it opens by itself only once. */
export const ONBOARDING_COMPLETED_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.onboardingCompleted`;
/* Likewise: the value is the key already written, the name is the one the list now has. */
export const DISMISSED_RECOMMENDED_SERVERS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.dismissedRecommendedBackends`;

/** Key prefix for per-conversation resumable stream state, conversationId is appended */
export const STREAM_RESUME_LOCALSTORAGE_KEY_PREFIX = `${STORAGE_APP_NAME}.streamResume.`;

// Deprecated old key names (kept for backward compat while users migrate)
/** @deprecated Remote servers are settings-backed now; the demo build kept them here */
export const LEGACY_TUNNEL_SERVERS_LOCALSTORAGE_KEY = 'llama_servers';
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

/** The revision of each session, and of the groups, this browser last had in step with llama-server's copy on disk */
export const SESSION_SYNC_REVISIONS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.sessionSyncRevisions`;

/** How long the session sync gathers writes before it sends the changed sessions, ms */
export const SESSION_SYNC_DEBOUNCE_MS = 1000;
