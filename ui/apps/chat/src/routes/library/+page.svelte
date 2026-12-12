<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Tabs from '@ggml-org/llama-ui/ui/tabs';
	import { Plus } from '@lucide/svelte';
	import {
		LibraryAttachments,
		LibraryPrompts,
		LibrarySkills,
		SearchInput
	} from '@ggml-org/llama-ui/chat/components/app/index.ts';
	import { APP_NAME, LIBRARY_TABS } from '@ggml-org/llama-ui/chat/constants/index.ts';
	import { LibraryTab } from '@ggml-org/llama-ui/chat/enums/index.ts';

	let tab = $state(LibraryTab.PROMPTS);
	let query = $state('');
	let creatingPrompt = $state(false);

	const searchPlaceholder = $derived(LIBRARY_TABS.find((entry) => entry.value === tab)?.search);
</script>

<svelte:head>
	<title>Library - {APP_NAME}</title>
</svelte:head>

<!-- the Models page's frame: the same top, and on a phone the title in the corner row -->
<div
	class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 pt-(--corner-control-top) pb-16 max-md:pb-safe-24 md:px-12 md:pt-18"
	data-title-in-corner-row
>
	<div class="flex items-start gap-4">
		<div class="flex min-w-0 flex-col gap-1 max-md:pl-13">
			<h1 class="text-heading tracking-tight max-md:flex max-md:h-10 max-md:items-center">
				Library
			</h1>

			<p class="text-body-sm text-muted-foreground">
				The prompts you reuse, the files of your chats and the skills at hand, in one place.
			</p>
		</div>

		{#if tab === LibraryTab.PROMPTS}
			<!-- on a phone its icon alone, in the corner row beside the title -->
			<Button
				aria-label="New prompt"
				class="ml-auto shrink-0 gap-1.5 max-md:size-10 max-md:px-0"
				onclick={() => (creatingPrompt = true)}
				size="sm"
			>
				<Plus class="size-icon-md" />

				<span class="max-md:sr-only">New prompt</span>
			</Button>
		{/if}
	</div>

	<Tabs.Root class="gap-6" onValueChange={(value) => (tab = value as LibraryTab)} value={tab}>
		<div class="flex flex-wrap items-center gap-2">
			<Tabs.List>
				{#each LIBRARY_TABS as entry (entry.value)}
					<Tabs.Trigger value={entry.value}>{entry.label}</Tabs.Trigger>
				{/each}
			</Tabs.List>

			<SearchInput
				bind:value={query}
				class="ml-auto w-full sm:w-64"
				placeholder={searchPlaceholder}
				size="sm"
			/>
		</div>

		<Tabs.Content value={LibraryTab.PROMPTS}>
			<LibraryPrompts bind:creating={creatingPrompt} {query} />
		</Tabs.Content>

		<!-- a panel stays in the page while its tab is not shown, so what it holds is mounted only
		     while it is: the files and the skills are read when their tab opens -->
		<Tabs.Content value={LibraryTab.ATTACHMENTS}>
			{#if tab === LibraryTab.ATTACHMENTS}
				<LibraryAttachments {query} />
			{/if}
		</Tabs.Content>

		<Tabs.Content value={LibraryTab.SKILLS}>
			{#if tab === LibraryTab.SKILLS}
				<LibrarySkills {query} />
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</div>
