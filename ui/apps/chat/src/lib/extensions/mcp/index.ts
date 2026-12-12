/**
 * The MCP extension: everything Llama Chat does with MCP servers reaches the
 * core through what `activate` contributes here.
 *
 * The protocol client is `@ggml-org/llama-mcp`, set up in `client.ts`. The
 * rest is in this folder: `stores/` (mcpStore, the host role), `oauth/` (the
 * sign-in flow), `components/`, and the glue files beside this one, one per
 * group of extension points. The core does not import any of it.
 */

import { contributeComposer } from '#lib/extensions/mcp/composer.ts';
import { contributeOnboarding } from '#lib/extensions/mcp/onboarding.ts';
import { contributePrompts } from '#lib/extensions/mcp/prompts.ts';
import { contributeRenderers } from '#lib/extensions/mcp/renderers.ts';
import { contributeSettings } from '#lib/extensions/mcp/settings.ts';
import { startSignIn } from '#lib/extensions/mcp/sign-in.ts';
import { contributeSkillSource } from '#lib/extensions/mcp/skills/source.ts';
import { loadConfigFile, startHealthChecks } from '#lib/extensions/mcp/startup.svelte.ts';
import { contributeTools } from '#lib/extensions/mcp/tools.ts';
import type { Extension } from '#lib/extensions/types.ts';

const mcp: Extension = {
	activate(ctx) {
		contributeComposer(ctx);
		contributeOnboarding(ctx);
		contributePrompts(ctx);
		contributeRenderers(ctx);
		contributeSettings(ctx);
		contributeSkillSource(ctx);
		contributeTools(ctx);

		const stopHealthChecks = startHealthChecks();
		const stopSignIn = startSignIn();

		void loadConfigFile();

		return () => {
			stopHealthChecks();
			stopSignIn();
		};
	}
};

export default mcp;
