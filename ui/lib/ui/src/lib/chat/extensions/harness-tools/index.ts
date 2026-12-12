/**
 * The tools of the coding agent that runs the conversations, when there is one (proof of
 * concept): see provider.svelte.ts.
 */

import { harnessToolProvider } from '#lib/chat/extensions/harness-tools/provider.svelte.ts';
import type { Extension } from '#lib/chat/extensions/types.ts';

const harnessTools: Extension = {
	activate(ctx) {
		ctx.contribute('tools', harnessToolProvider);
		void harnessToolProvider.prepare?.();
	}
};

export default harnessTools;
