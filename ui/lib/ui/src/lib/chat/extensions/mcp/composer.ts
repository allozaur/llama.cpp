/**
 * What MCP adds to the chat form: the form that asks for an MCP prompt's
 * arguments, and the resources attached to the next message, a skill picked
 * in `/skill` among them. The prompts and the skills themselves are listed
 * through their sources points (see `prompts.ts` and `skills/source.ts`).
 */

import ComposerMcpPromptArguments from '#lib/chat/extensions/mcp/components/contributions/ComposerMcpPromptArguments.svelte';
import ComposerMcpResources from '#lib/chat/extensions/mcp/components/contributions/ComposerMcpResources.svelte';
import { MCP_PROMPT_ARGUMENTS_PICKER_ID } from '#lib/chat/extensions/mcp/prompt-arguments.svelte.ts';
import { mcpStore } from '#lib/chat/extensions/mcp/stores/index.svelte.ts';
import type { ExtensionContext } from '#lib/chat/extensions/types.ts';

export function contributeComposer(ctx: ExtensionContext): void {
	// opened where an MCP prompt that takes arguments is picked
	ctx.contribute('composerPickers', {
		component: ComposerMcpPromptArguments,
		id: MCP_PROMPT_ARGUMENTS_PICKER_ID
	});

	ctx.contribute('composerAttachments', {
		component: ComposerMcpResources,
		consume: () => mcpStore.consumeResourceAttachmentsAsExtras(),
		hasPending: () => mcpStore.resources.hasAttachments
	});
}
