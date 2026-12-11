/**
 * What MCP adds to the chat form: the form that asks for an MCP prompt's
 * arguments, the `/skill` command with its picker of the skills servers
 * publish, and the resources attached to the next message. The prompts
 * themselves are listed through the prompt sources point (see `prompts.ts`).
 */

import ComposerMcpPromptArguments from '#lib/extensions/mcp/components/contributions/ComposerMcpPromptArguments.svelte';
import ComposerMcpResources from '#lib/extensions/mcp/components/contributions/ComposerMcpResources.svelte';
import ComposerMcpSkills from '#lib/extensions/mcp/components/contributions/ComposerMcpSkills.svelte';
import { MCP_PROMPT_ARGUMENTS_PICKER_ID } from '#lib/extensions/mcp/prompt-arguments.svelte.ts';
import { MCP_SKILLS_PICKER_ID } from '#lib/extensions/mcp/skills/constants.ts';
import { mcpStore } from '#lib/extensions/mcp/stores/index.svelte.ts';
import { skillServersInUse } from '#lib/extensions/mcp/tools.ts';
import type { ExtensionContext } from '#lib/extensions/types.ts';

export function contributeComposer(ctx: ExtensionContext): void {
	// opened where an MCP prompt that takes arguments is picked
	ctx.contribute('composerPickers', {
		component: ComposerMcpPromptArguments,
		id: MCP_PROMPT_ARGUMENTS_PICKER_ID
	});

	ctx.contribute('composerCommands', {
		description: 'Use a skill of an MCP server',
		isEnabled: () => skillServersInUse().length > 0,
		name: 'skill',
		// before the built-in commands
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
