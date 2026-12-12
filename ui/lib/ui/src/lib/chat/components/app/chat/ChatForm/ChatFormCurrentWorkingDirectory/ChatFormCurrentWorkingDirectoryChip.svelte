<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as HoverCard from '@ggml-org/llama-ui/ui/hover-card';
	import { Folder, FolderPlus, Folders, X } from '@lucide/svelte';
	import {
		ENVIRONMENT_WORKTREE_TOOLTIP,
		FOLDERS_COUNT_LABEL,
		REMOVE_FOLDER_LABEL,
		SET_WORKING_DIRECTORY_LABEL
	} from '#lib/chat/constants/index.ts';
	import { abbreviateHome, abbreviateWorkingDir } from '#lib/chat/utils/index.ts';

	const HOVER_CARD_OPEN_DELAY_MS = 200;

	interface Props {
		/** The folders the chat works in, the one its tools run in first. */
		folders?: string[];
		homeBase?: string | null;
		/** Offers the hover card, which lists the folders: off on a phone, which has no hover. */
		showTooltip?: boolean;
		/** The worktree a folder's tools work in, which the hover card names under the folder. */
		worktreeOf?: (folder: string) => string | null | undefined;
		/** Removes a folder from the chat, from the key beside it in the hover card. */
		onRemove?: (folder: string) => void;
	}

	let {
		folders = [],
		homeBase = null,
		onRemove,
		showTooltip = false,
		worktreeOf
	}: Props = $props();

	// one folder shows its path, as a single working directory did; more show how many
	const displayLabel = $derived(
		folders.length === 0
			? SET_WORKING_DIRECTORY_LABEL
			: folders.length === 1
				? abbreviateWorkingDir(folders[0], homeBase)
				: FOLDERS_COUNT_LABEL(folders.length)
	);
	const Icon = $derived(
		folders.length === 0 ? FolderPlus : folders.length === 1 ? Folder : Folders
	);
</script>

<span
	class={[
		'text-muted-foreground inline-flex items-center gap-1.5 group',
		folders.length > 0 && 'text-foreground'
	]}
>
	<div class="flex min-w-0 items-center gap-1.5 cursor-pointer">
		<Icon class="size-icon-sm" />

		{#if showTooltip && folders.length > 0}
			<HoverCard.Root openDelay={HOVER_CARD_OPEN_DELAY_MS}>
				<HoverCard.Trigger>
					{#snippet child({ props })}
						<span {...props} class="max-w-64 truncate">{displayLabel}</span>
					{/snippet}
				</HoverCard.Trigger>

				<!-- the folders one after another, each with its worktree and a key that removes it -->
				<HoverCard.Content align="start" class="w-auto max-w-[min(32rem,90vw)] p-1" side="top">
					<ul class="flex flex-col">
						{#each folders as folder (folder)}
							{@const worktree = worktreeOf?.(folder)}
							<li class="flex items-center gap-2 rounded-md py-1 pr-1 pl-2">
								<div class="flex min-w-0 flex-1 flex-col">
									<span class="truncate font-mono text-body-sm" title={folder}>
										{abbreviateHome(folder, homeBase)}
									</span>

									{#if worktree}
										<span class="truncate text-caption text-muted-foreground" title={worktree}>
											{ENVIRONMENT_WORKTREE_TOOLTIP(abbreviateHome(worktree, homeBase))}
										</span>
									{/if}
								</div>

								{#if onRemove}
									<Button
										aria-label={REMOVE_FOLDER_LABEL(abbreviateHome(folder, homeBase))}
										class="shrink-0 text-muted-foreground hover:text-foreground"
										onclick={() => onRemove(folder)}
										size="icon-sm"
										variant="ghost"
									>
										<X class="size-icon-xs" />
									</Button>
								{/if}
							</li>
						{/each}
					</ul>
				</HoverCard.Content>
			</HoverCard.Root>
		{:else}
			<span class="max-w-64 truncate">{displayLabel}</span>
		{/if}
	</div>
</span>
