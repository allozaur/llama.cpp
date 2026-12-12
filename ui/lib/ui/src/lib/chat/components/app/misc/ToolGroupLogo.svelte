<script lang="ts">
	import PiLogo from '#lib/chat/components/app/misc/PiLogo.svelte';
	import {
		BUILT_IN_TOOLS_GROUP_KEY,
		ICON_CLASS_DEFAULT,
		LLAMA_ICON_GLYPH
	} from '#lib/chat/constants/index.ts';
	import { ToolSource } from '#lib/chat/enums/index.ts';
	import type { ToolSettingsGroup } from '#lib/chat/hooks/use-tool-settings.svelte.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		/** Drawn for a group that has no logo of its own. */
		children?: Snippet;
		group: ToolSettingsGroup;
	}

	let { children, group }: Props = $props();
</script>

<!-- the logo of who runs a group's tools: the app for its own, the coding agent for the agent's -->
{#if group.key === BUILT_IN_TOOLS_GROUP_KEY}
	<span aria-hidden="true" class="shrink-0">{LLAMA_ICON_GLYPH}</span>
{:else if group.members[0]?.source === ToolSource.HARNESS}
	<PiLogo class="{ICON_CLASS_DEFAULT} shrink-0" />
{:else}
	{@render children?.()}
{/if}
