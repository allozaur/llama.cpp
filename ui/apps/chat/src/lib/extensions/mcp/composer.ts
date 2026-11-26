/**
 * What MCP adds to the chat form: the `/prompt` command with its picker of
 * MCP prompts, the `/skill` command with its picker of the skills servers
 * publish, and the resources attached to the next message.
 */

import ComposerMcpPrompts from '#lib/extensions/mcp/components/contributions/ComposerMcpPrompts.svelte';
import ComposerMcpResources from '#lib/extensions/mcp/components/contributions/ComposerMcpResources.svelte';
import ComposerMcpSkills from '#lib/extensions/mcp/components/contributions/ComposerMcpSkills.svelte';
import { MCP_SKILLS_PICKER_ID } from '#lib/extensions/mcp/skills/constants.ts';
import { mcpStore } from '#lib/extensions/mcp/stores/index.svelte.ts';
import { skillServersInUse } from '#lib/extensions/mcp/tools.ts';
import type { ExtensionContext } from '#lib/extensions/types.ts';

export const MCP_PROMPTS_PICKER_ID = 'mcp-prompts';

/**
 * Whether a server could offer prompts: any saved server, whether or not its tools are on.
 * Prompts are picked by hand, so the tools policy does not apply to them.
 */
export function hasPromptServers(): boolean {
	return mcpStore.isFeatureEnabled && mcpStore.getServers().some((s) => s.url.trim());
}

export function contributeComposer(ctx: ExtensionContext): void {
	ctx.contribute('composerCommands', {
		description: 'Insert an MCP prompt',
		isEnabled: hasPromptServers,
		name: 'prompt',
		// first in the list, before the built-in commands
		order: -1,
		run: (composer, args) => composer.openPicker(MCP_PROMPTS_PICKER_ID, args.trim()),
		takesArgument: true
	});

	ctx.contribute('composerPickers', {
		component: ComposerMcpPrompts,
		id: MCP_PROMPTS_PICKER_ID
	});

	ctx.contribute('composerCommands', {
		description: 'Use a skill of an MCP server',
		isEnabled: () => skillServersInUse().length > 0,
		name: 'skill',
		// with /prompt, before the built-in commands
		order: -1,
		run: (composer, args) => composer.openPicker(MCP_SKILLS_PICKER_ID, args.trim()),
		takesArgument: true
	});

	ctx.contribute('composerPickers', {
		component: ComposerMcpSkills,
		id: MCP_SKILLS_PICKER_ID
	});

	ctx.contribute('composerAttachments', {
		component: ComposerMcpResources,
		consume: () => mcpStore.consumeResourceAttachmentsAsExtras(),
		hasPending: () => mcpStore.resources.hasAttachments
	});
}
