import { AGENT_ENABLED } from '#lib/chat/constants/index.ts';
import type { ExtensionManifest } from '#lib/chat/extensions/types.ts';

/**
 * The extensions this build of Llama Chat is composed with, all on by default. Each `load` is a
 * dynamic import, so the core never imports an extension's own code. Their contributions come
 * in this order: Llama Chat's own tools first. A chat-only build (VITE_PUBLIC_AGENTIC=false) has
 * no tools, so it is composed without any. The harness tools are listed only while a coding
 * agent runs the conversations, in place of all the others.
 */
export const BUILT_IN_EXTENSIONS: ExtensionManifest[] = AGENT_ENABLED
	? [
			{ id: 'built-in-tools', load: () => import('#lib/chat/extensions/built-in-tools/index.ts') },
			{ id: 'mcp', load: () => import('#lib/chat/extensions/mcp/index.ts') },
			{ id: 'harness-tools', load: () => import('#lib/chat/extensions/harness-tools/index.ts') }
		]
	: [];
