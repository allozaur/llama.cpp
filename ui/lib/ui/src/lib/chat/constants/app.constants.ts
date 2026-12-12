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
 * The app a session is made in, as its trace names it (`harness`, which the Hub credits it to):
 * Llama Code, the build with llama-server's own tools, or Llama Chat.
 */
export const APP_HARNESS = SERVER_TOOLS_ENABLED ? 'llama-code' : 'llama.app';

/**
 * Whether this build lists every settings section from the start and has the models manager and
 * the conversation tabs: Llama Code's does (`VITE_PUBLIC_ADVANCED=true`). Llama Chat's lists the
 * advanced sections once the switch at the foot of General is on.
 */
export const ADVANCED_ENABLED = import.meta.env?.VITE_PUBLIC_ADVANCED === 'true';

/**
 * Whether this build can share conversations to Hugging Face: a build has the
 * sharing and its sign-in unless made with VITE_PUBLIC_HUGGING_FACE=false
 * (see vite.config.ts).
 */
export const HUGGING_FACE_ENABLED = import.meta.env?.VITE_PUBLIC_HUGGING_FACE !== 'false';

/** On <html> while this page runs a conversation, so a native window hosting it keeps it alive. */
export const CHAT_RUNNING_ATTRIBUTE = 'data-chat-running';

/** A native app window's opening fade (see useAppOpen), as long as its animation in app.css. */
export const APP_OPEN_MS = 400;
/** How long the opening waits for the server's answer before it shows the app, connecting. */
export const APP_OPEN_SERVER_WAIT_MS = 600;
/** How long the opening waits for the chats and the groups before it shows the app anyway. */
export const APP_OPEN_WAIT_MAX_MS = 2000;
