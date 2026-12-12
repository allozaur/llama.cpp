export const APP_NAME = import.meta.env?.VITE_PUBLIC_APP_NAME || 'Llama Chat';

/**
 * False in a chat-only build (`VITE_PUBLIC_AGENTIC=false`): no tools, no MCP and
 * no agentic loop, only a message and its reply. Such a build leaves Llama
 * Harness's loop out of the bundle (see vite.config.ts). A full build still
 * shows tools and MCP only for a server that offers them: read
 * `agentMode.fromServer`, not this constant, to decide what to show.
 */
export const AGENT_ENABLED = import.meta.env?.VITE_PUBLIC_AGENTIC !== 'false';

/**
 * Whether this build uses llama-server's own tools (files and commands on its machine, with the
 * working folder, the approval modes and the background tasks): Llama Code's does
 * (`VITE_PUBLIC_SERVER_TOOLS=true`), Llama Chat's doesn't. Either runs MCP and the browser's tools.
 */
export const SERVER_TOOLS_ENABLED = import.meta.env?.VITE_PUBLIC_SERVER_TOOLS === 'true';

/**
 * Whether this build has the advanced settings, the models manager and the conversation tabs:
 * Llama Code's does (`VITE_PUBLIC_ADVANCED=true`). Llama Chat's has the first settings page
 * alone, and every setting it doesn't show runs at its default (see `BASIC_HIDDEN_SETTING_KEYS`).
 */
export const ADVANCED_ENABLED = import.meta.env?.VITE_PUBLIC_ADVANCED === 'true';

/**
 * Whether this build can share conversations to Hugging Face: a build has the
 * sharing and its sign-in unless made with VITE_PUBLIC_HUGGING_FACE=false
 * (see vite.config.ts).
 */
export const HUGGING_FACE_ENABLED = import.meta.env?.VITE_PUBLIC_HUGGING_FACE !== 'false';
