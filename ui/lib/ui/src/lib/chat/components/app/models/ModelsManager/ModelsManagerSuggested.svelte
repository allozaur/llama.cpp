<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { ModelsSection } from '#lib/chat/components/app/index.ts';
	import { ModelsDiscoverList } from '#lib/chat/components/app/models/discover/index.ts';
	import { DISCOVER_ICON } from '#lib/chat/constants/index.ts';
	import { modelsDiscoverStore, modelsStore, uiStore } from '#lib/chat/stores/index.ts';
	import { repoOf } from '#lib/chat/utils/index.ts';
	import { untrack } from 'svelte';

	/** Placeholder rows while the first catalog batch is on its way. */
	const SKELETON_COUNT = 4;
	/** Suggestions shown at first, and added by each "Show more": the page is about the models already here. */
	const SUGGESTED_WINDOW = 6;

	// a model with any of its quants here already is listed above, not recommended again; a search
	// still finds it. Repo ids are case-insensitive on the Hub
	let installedRepos = $derived(
		new Set(modelsStore.models.map((option) => repoOf(option.model).toLowerCase()))
	);
	let models = $derived(
		modelsDiscoverStore.suggested.filter((model) => !installedRepos.has(model.id.toLowerCase()))
	);
	let isFirstLoad = $derived(modelsDiscoverStore.loading && models.length === 0);
	let shown = $state(SUGGESTED_WINDOW);
	let hiddenCount = $derived(Math.max(0, models.length - shown));

	// untracked: fetch() toggles its loading flag synchronously, and tracking it would
	// re-run the effect on every toggle - an endless retry while a repo stays failed
	$effect(() => {
		untrack(() => void modelsDiscoverStore.fetch());
	});
</script>

{#snippet icon()}
	<DISCOVER_ICON class="size-3.5 shrink-0" />
{/snippet}

<!-- models worth adding, under the ones already here and in the same rows as a search's -->
<ModelsSection
	count={isFirstLoad ? undefined : models.length}
	error={Boolean(modelsDiscoverStore.error)}
	{icon}
	label="Recommended models"
	loading={modelsDiscoverStore.loading}
	persistKey="discover-suggested"
	sectionHeaderClass="m-0 rounded-lg px-2 py-2 text-body-sm font-semibold text-foreground/85 select-none transition-colors hover:bg-muted max-md:px-3"
	sticky
	stickyClass="sticky z-10 bg-muted/70 backdrop-blur-lg"
>
	<div class="pb-3">
		{#if modelsDiscoverStore.error && models.length === 0}
			<div class="flex items-center gap-3 px-2 py-3 max-md:px-3">
				<p class="text-body-sm text-destructive">{modelsDiscoverStore.error}</p>

				<Button onclick={() => void modelsDiscoverStore.fetch()} size="sm" variant="outline">
					Retry
				</Button>
			</div>
		{:else}
			<ModelsDiscoverList
				activeId={uiStore.hubModelFocus}
				loading={isFirstLoad}
				loadingSkeletonRowsCount={SKELETON_COUNT}
				models={models.slice(0, shown)}
				onSelect={(id) => uiStore.openHubModelDetails(id)}
				showBaseModelAvatar
			/>

			{#if hiddenCount > 0}
				<button
					class="w-full cursor-pointer rounded-md px-2.5 py-2 text-left text-caption text-muted-foreground transition hover:bg-muted/40"
					onclick={() => (shown += SUGGESTED_WINDOW)}
					type="button"
				>
					Show {Math.min(SUGGESTED_WINDOW, hiddenCount)} more
				</button>
			{/if}
		{/if}
	</div>
</ModelsSection>
