<script lang="ts">
	import { ModelsSection } from '#lib/chat/components/app/index.ts';
	import { ModelsDiscoverList } from '#lib/chat/components/app/models/discover/index.ts';
	import { DISCOVER_ICON } from '#lib/chat/constants/index.ts';
	import { modelsDiscoverStore, uiStore } from '#lib/chat/stores/index.ts';

	interface Props {
		/** The search term as typed; the store answers it once the debounce settles. */
		query: string;
	}

	let { query }: Props = $props();

	// a term the store has not answered yet is still on its way
	let pending = $derived(
		modelsDiscoverStore.searching || query.trim() !== modelsDiscoverStore.query
	);
	let results = $derived(modelsDiscoverStore.searchResults);

	/** Placeholders while a search is on its way. */
	const SKELETON_COUNT = 4;
</script>

{#snippet icon()}
	<DISCOVER_ICON class="size-3.5 shrink-0" />
{/snippet}

<ModelsSection
	count={pending ? undefined : results.length}
	error={Boolean(modelsDiscoverStore.searchError)}
	{icon}
	label="On Hugging Face"
	loading={pending}
	persistKey="hub-results"
	sectionHeaderClass="m-0 rounded-lg px-2 py-2 text-body-sm font-semibold text-foreground/85 select-none transition-colors hover:bg-muted max-md:px-3"
	sticky
	stickyClass="sticky z-10 bg-muted/70 backdrop-blur-lg"
>
	<div class="pb-3">
		{#if modelsDiscoverStore.searchError && !pending}
			<p class="px-2 py-3 text-body-sm text-destructive max-md:px-3">
				{modelsDiscoverStore.searchError}
			</p>
		{:else if !pending && results.length === 0}
			<p class="px-2 py-3 text-body-sm text-muted-foreground max-md:px-3">
				No GGUF models on Hugging Face match this search.
			</p>
		{:else}
			<ModelsDiscoverList
				activeId={uiStore.hubModelFocus}
				loading={pending}
				loadingSkeletonRowsCount={SKELETON_COUNT}
				models={results}
				onSelect={(id) => uiStore.openHubModelDetails(id)}
				showBaseModelAvatar
			/>
		{/if}
	</div>
</ModelsSection>
