<script lang="ts">
	import { SearchInput } from '@ggml-org/llama-ui/app/forms';
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Skeleton } from '@ggml-org/llama-ui/ui/skeleton';
	import { ChevronLeft, ChevronRight, Plus } from '@lucide/svelte';
	import { ChatFormPickerPromptOrigin } from '#lib/chat/components/app/index.ts';
	import {
		ATTACHMENT_MENU_TEXT,
		ICON_CLASS_DEFAULT,
		PROMPT_ICON,
		PROMPT_SEARCH_MIN_ITEMS,
		PROMPT_SKELETON_ROWS,
		PROMPT_USE_OPTIONS
	} from '#lib/chat/constants/index.ts';
	import { getChatFormActionsContext } from '#lib/chat/contexts/index.ts';
	import { type PromptItem, usePromptList } from '#lib/chat/hooks/use-prompt-list.svelte.ts';
	import { chatStore } from '#lib/chat/stores/index.ts';

	interface Props {
		/** A use was picked for a prompt: the menu closes for it. */
		onPromptUse?: () => void;
		/** Opens the dialog a new library prompt is written in. */
		onCreateNew?: () => void;
	}

	let { onCreateNew, onPromptUse }: Props = $props();

	const chatFormActions = getChatFormActionsContext();
	const prompts = usePromptList();

	let subOpen = $state(false);
	/** The prompt whose uses the list has made way for. */
	let picked = $state<PromptItem | null>(null);

	const uses = $derived(
		PROMPT_USE_OPTIONS.filter((option) => !option.needsSystemMessage || chatStore.systemPrompt)
	);

	// opening the list is the need for the prompts; it opens on the list, not on a prompt's uses
	$effect(() => {
		if (!subOpen) return;

		picked = null;
		void prompts.load();
	});
</script>

<DropdownMenu.Sub bind:open={subOpen}>
	<DropdownMenu.SubTrigger class="flex cursor-pointer items-center gap-2">
		<PROMPT_ICON class={ICON_CLASS_DEFAULT} />

		<span>{ATTACHMENT_MENU_TEXT.PROMPT}</span>
	</DropdownMenu.SubTrigger>

	<DropdownMenu.SubContent class="w-72 p-0">
		{#if picked}
			{@const { entry, source } = picked}

			<div class="p-2">
				<!-- back to the list: the menu stays open -->
				<DropdownMenu.Item
					class="cursor-pointer"
					onSelect={(event) => {
						event.preventDefault();
						picked = null;
					}}
				>
					<ChevronLeft class={ICON_CLASS_DEFAULT} />

					<span class="line-clamp-1 text-label">{entry.title}</span>
				</DropdownMenu.Item>

				<!-- the same 8px above and below as around the menu's edge -->
				<DropdownMenu.Separator class="my-2" />

				{#each uses as option (option.use)}
					<DropdownMenu.Item
						class="cursor-pointer items-start gap-2"
						onclick={() => {
							onPromptUse?.();
							chatFormActions.onPromptUse?.(source, entry, option.use);
						}}
					>
						<option.icon class="{ICON_CLASS_DEFAULT} mt-0.5" />

						<span class="flex flex-col gap-0.5">
							<span>{option.label}</span>

							<span class="text-caption text-muted-foreground">{option.description}</span>
						</span>
					</DropdownMenu.Item>
				{/each}
			</div>
		{:else}
			{#if prompts.total >= PROMPT_SEARCH_MIN_ITEMS}
				<!-- keys typed here search the list: the menu's own typeahead stays out of it -->
				<div class="p-2 pb-0" onkeydown={(event) => event.stopPropagation()} role="presentation">
					<SearchInput bind:value={prompts.searchQuery} placeholder="Search prompts..." size="sm" />
				</div>
			{/if}

			<div class="max-h-80 overflow-y-auto p-2">
				{#if onCreateNew}
					<DropdownMenu.Item class="cursor-pointer" onclick={onCreateNew}>
						<Plus class={ICON_CLASS_DEFAULT} />

						<span>{ATTACHMENT_MENU_TEXT.CREATE_PROMPT}</span>
					</DropdownMenu.Item>
				{/if}

				{#each prompts.groups as group, index (group.source.id)}
					<!-- as far from the row above as the list's edge is -->
					{#if onCreateNew || index > 0}
						<DropdownMenu.Separator class="my-2" />
					{/if}

					<DropdownMenu.Label>{group.source.label}</DropdownMenu.Label>

					{#each group.entries as entry (entry.id)}
						<!-- a prompt opens its uses in place of the list: the menu stays open -->
						<DropdownMenu.Item
							class="cursor-pointer gap-2"
							onSelect={(event) => {
								event.preventDefault();
								picked = { entry, source: group.source };
							}}
						>
							<span class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
								<!-- the library's prompts sit under its own heading: only another origin is named -->
								{#if entry.origin !== group.source.label}
									<span class="flex w-full items-center gap-1.5">
										<ChatFormPickerPromptOrigin {entry} source={group.source} />

										{#if entry.argumentCount > 0}
											<Badge class="ml-auto shrink-0" variant="secondary">
												{entry.argumentCount} arg{entry.argumentCount > 1 ? 's' : ''}
											</Badge>
										{/if}
									</span>
								{/if}

								<span class="line-clamp-1 text-label">{entry.title}</span>

								{#if entry.excerpt ?? entry.description}
									<span class="line-clamp-2 w-full text-caption text-muted-foreground">
										{entry.excerpt ?? entry.description}
									</span>
								{/if}
							</span>

							<ChevronRight class="{ICON_CLASS_DEFAULT} shrink-0 text-muted-foreground" />
						</DropdownMenu.Item>
					{/each}
				{/each}

				<!-- a source that has not answered yet holds its place -->
				{#each prompts.pendingSources as source (source.id)}
					<DropdownMenu.Separator />

					<DropdownMenu.Label>{source.label}</DropdownMenu.Label>

					<!-- eslint-disable-next-line @typescript-eslint/no-unused-vars -->
					{#each { length: PROMPT_SKELETON_ROWS } as _, index (index)}
						<div aria-hidden="true" class="flex flex-col gap-1.5 px-2 py-1.5">
							<Skeleton class="h-3.5 w-2/5" />

							<Skeleton class="h-3 w-4/5" />
						</div>
					{/each}
				{/each}

				{#if prompts.total > 0 && prompts.groups.length === 0}
					<div class="p-2 text-caption text-muted-foreground">No matching prompt</div>
				{/if}
			</div>
		{/if}
	</DropdownMenu.SubContent>
</DropdownMenu.Sub>
