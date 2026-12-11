<script lang="ts">
	import ModelsManagerFilters from './ModelsManagerFilters.svelte';
	import { hasActiveFilters } from './utils';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Search, X } from '@lucide/svelte';
	import { GlassKey } from '#lib/components/app/actions/index.ts';
	import { SearchInput } from '#lib/components/app/forms/index.ts';
	import type { ModalityKey } from '#lib/constants/index.ts';
	import { ModelCapability } from '#lib/enums/index.ts';
	import { deviceStore, serversStore, uiStore } from '#lib/stores/index.ts';
	import { type Snippet,tick } from 'svelte';

	interface Props {
		/** Capabilities a model must have every one of. */
		capabilities?: ModelCapability[];
		/** Smallest context a model must support; 0 keeps every model. */
		contextLimit?: number;
		filter?: string;
		/** Modalities a model must support at least one of. */
		modalities?: ModalityKey[];
		/** Order control, rendered past the filters; the grid's, which has no headers. */
		sortControl?: Snippet;
		/** Repos each server contributes to the current search, for the filter menu. */
		serverCounts?: Record<string, number>;
		/** Server ids to keep; empty keeps every server. */
		servers?: string[];
		/** Rendered at the toolbar's right end, past the filters. */
		toolbarEnd?: Snippet;
	}

	let {
		capabilities = $bindable<ModelCapability[]>([]),
		contextLimit = $bindable(0),
		filter = $bindable(''),
		modalities = $bindable<ModalityKey[]>([]),
		serverCounts = {},
		servers = $bindable<string[]>([]),
		sortControl,
		toolbarEnd
	}: Props = $props();

	let hasFilters = $derived(
		hasActiveFilters(contextLimit, modalities, capabilities) || servers.length > 0
	);
	let filterInput = $state<HTMLInputElement | null>(null);
	// on a phone the search hides behind a corner key, and stays out while a query is typed
	let isSearchOpen = $state(false);
	let showSearch = $derived(!deviceStore.isMobile || isSearchOpen || filter.length > 0);

	async function toggleSearch(): Promise<void> {
		if (showSearch && !filter) {
			isSearchOpen = false;

			return;
		}

		isSearchOpen = true;
		await tick();
		filterInput?.focus();
	}

	// The search takes the focus when the models page opens: the input mounts a frame
	// or two after the page (the toolbar renders below the table in the DOM), so the
	// poll retries until the ref lands or gives up.
	$effect(() => {
		let frames = 0;
		let handle = requestAnimationFrame(function focusFilter() {
			if (filterInput) {
				filterInput.focus({ preventScroll: true });

				return;
			}

			if (frames++ < 20) handle = requestAnimationFrame(focusFilter);
		});

		return () => cancelAnimationFrame(handle);
	});
</script>

<!-- Below md the search takes a row of its own and the filters follow it. -->
{#if deviceStore.isMobile}
	<!-- across from the menu key, the same glass key -->
	<GlassKey
		aria-expanded={showSearch}
		class="sidebar-reveal-pin-top fixed top-(--corner-control-top) right-4 z-20"
		icon={showSearch && !filter ? X : Search}
		label={showSearch && !filter ? 'Close search' : 'Search models'}
		onclick={toggleSearch}
	/>
{/if}

<div class="flex shrink-0 flex-wrap items-center gap-2 pb-6 max-md:gap-3 md:flex-nowrap">
	{#if showSearch}
		<SearchInput
			bind:ref={filterInput}
			bind:value={filter}
			class="w-full md:w-auto md:max-w-64"
			placeholder={uiStore.isDiscoverEnabled
				? 'Search models or Hugging Face'
				: 'Search your models'}
			size={deviceStore.isMobile ? 'default' : 'sm'}
		/>
	{/if}

	<ModelsManagerFilters
		bind:capabilities
		bind:contextLimit
		bind:modalities
		bind:servers
		availableServers={serversStore.enabled}
		{serverCounts}
	/>

	{#if hasFilters}
		<Button
			class="gap-1.5 text-muted-foreground"
			onclick={() => {
				servers = [];
				contextLimit = 0;
				modalities = [];
				capabilities = [];
			}}
			size="sm"
			variant="ghost"
		>
			<X class="size-icon-md" />

			Clear filters
		</Button>
	{/if}

	<div class="ml-auto flex items-center gap-2">
		{@render sortControl?.()}

		{@render toolbarEnd?.()}
	</div>
</div>
