<script lang="ts">
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { Folder } from '@lucide/svelte';
	import {
		ENVIRONMENT_WORKTREE_TOOLTIP,
		SET_WORKING_DIRECTORY_LABEL
	} from '#lib/chat/constants/index.ts';
	import { abbreviateHome, abbreviateWorkingDir } from '#lib/chat/utils/index.ts';

	interface Props {
		directory?: string | null;
		homeBase?: string | null;
		showTooltip?: boolean;
		/** The session's own worktree, where its tools work: the hover names it under the folder. */
		worktree?: string | null;
	}

	let { directory = null, homeBase = null, showTooltip = false, worktree = null }: Props = $props();

	const displayLabel = $derived(
		directory ? abbreviateWorkingDir(directory, homeBase) : SET_WORKING_DIRECTORY_LABEL
	);
	// Full path surface: hover the abbreviated label to recall the exact directory.
	const displayLabelTitle = $derived(directory ?? '');
</script>

<span
	class={[
		'text-muted-foreground inline-flex items-center gap-1.5 group',
		directory && 'text-foreground'
	]}
>
	<div class="flex min-w-0 items-center gap-1.5 cursor-pointer">
		<Folder class="size-icon-sm" />

		{#if showTooltip && displayLabelTitle}
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<span {...props} class="max-w-64 truncate">{displayLabel}</span>
					{/snippet}
				</Tooltip.Trigger>

				<Tooltip.Content>
					<p>{displayLabelTitle}</p>

					{#if worktree}
						<p class="opacity-70">
							{ENVIRONMENT_WORKTREE_TOOLTIP(abbreviateHome(worktree, homeBase))}
						</p>
					{/if}
				</Tooltip.Content>
			</Tooltip.Root>
		{:else}
			<span class="max-w-64 truncate">{displayLabel}</span>
		{/if}
	</div>
</span>
