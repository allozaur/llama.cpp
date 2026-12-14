<!--
	Pick a model to download: the catalog's suggestions and a Hugging Face search, built from the
	Discover components and their store; a download's progress shows in the details pane. A picked row opens the same details pane Discover shows,
	whose download buttons are the app's one download path. With `audioOnly` it lists the catalog
	models that take audio input, for the voice step.
-->
<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { ArrowLeft, CheckCircle } from '@lucide/svelte';
	import { SearchInput } from '#lib/chat/components/app/forms/index.ts';
	import {
		ModelsDiscoverDetailsContainer,
		ModelsDiscoverList
	} from '#lib/chat/components/app/models/discover/index.ts';
	import {
		ICON_CLASS_DEFAULT,
		ONBOARDING_EMBEDDING_PIPELINE_TAGS,
		SETTINGS_KEYS
	} from '#lib/chat/constants/index.ts';
	import { HuggingFaceService } from '#lib/chat/services/index.ts';
	import { isHuggingFaceHubOn } from '#lib/chat/stores/huggingface.svelte.ts';
	import {
		modelsDiscoverStore,
		modelsStore,
		settingsStore,
		uiStore
	} from '#lib/chat/stores/index.ts';
	import type { HfModelInfo } from '#lib/chat/types/index.ts';
	import { onDestroy, untrack } from 'svelte';

	const SEARCH_DEBOUNCE_MS = 300;

	interface Props {
		/** List only the catalog models that take audio input, with no search. */
		audioOnly?: boolean;
		/** Says what was started, for the conversation to keep as the user's answer. */
		onAnswer?: (answer: string | undefined) => void;
	}

	let { audioOnly = false, onAnswer }: Props = $props();

	let selectedId = $state<string | null>(null);
	let searchQuery = $state('');
	let searchTimeout: ReturnType<typeof setTimeout> | null = null;

	// the suggestions and the search read Hugging Face: Discover needs the Hub (its MCP server) and the Models page
	let isOnline = $derived(uiStore.isDiscoverEnabled && HuggingFaceService.isEnabled());
	let isHubOn = $derived(isHuggingFaceHubOn());

	let downloadEntries = $derived(modelsStore.status.getDownloadEntries());

	let models = $derived.by(() => {
		if (!audioOnly) {
			return modelsDiscoverStore.query
				? modelsDiscoverStore.searchResults
				: modelsDiscoverStore.suggested;
		}

		const minSize = (model: HfModelInfo) =>
			modelsDiscoverStore.cachedSizeRangeFor(model.id)?.min ?? Number.POSITIVE_INFINITY;

		// smallest first: transcribing needs no large model
		return modelsDiscoverStore.catalogModels
			.filter(
				(model) =>
					modelsDiscoverStore.catalogSupportsAudio(model.id) &&
					!ONBOARDING_EMBEDDING_PIPELINE_TAGS.includes(model.pipeline_tag ?? '')
			)
			.sort((a, b) => minSize(a) - minSize(b));
	});

	let readyCount = $derived(
		audioOnly
			? modelsStore.models.filter((model) => modelsStore.props.modelSupportsAudio(model.model))
					.length
			: modelsStore.models.length
	);

	let error = $derived(
		modelsDiscoverStore.query ? modelsDiscoverStore.searchError : modelsDiscoverStore.error
	);

	// the Models page is the other half of Discover, after the Hub
	function showModelsPage() {
		settingsStore.updateConfig(SETTINGS_KEYS.SHOW_MODELS_MANAGER, true);
	}

	function handleSearch(query: string) {
		if (searchTimeout) clearTimeout(searchTimeout);

		searchTimeout = setTimeout(() => void modelsDiscoverStore.search(query), SEARCH_DEBOUNCE_MS);
	}

	// a download started from the details pane is the answer; the pane has no callback for it
	$effect(() => {
		const names = downloadEntries.map((entry) => entry.repoWithTag);

		untrack(() => onAnswer?.(names.length > 0 ? `Download ${names.join(', ')}` : undefined));
	});

	// untracked: fetch() flips its loading flag, which must not run this again
	$effect(() => {
		if (!isOnline) return;

		untrack(() => void modelsDiscoverStore.fetch());
	});

	// the store is shared with Discover, which expects the default list when it opens
	onDestroy(() => {
		if (searchTimeout) clearTimeout(searchTimeout);

		void modelsDiscoverStore.search('');
	});
</script>

{#if readyCount > 0}
	<p class="flex items-center gap-2 text-body-sm text-fg-success">
		<CheckCircle class={ICON_CLASS_DEFAULT} />

		{readyCount === 1 ? '1 model is' : `${readyCount} models are`} on the server.
	</p>
{/if}

{#if !isOnline}
	<div class="space-y-3 rounded-lg border border-border/60 p-4">
		{#if isHubOn}
			<p class="text-body-sm text-muted-foreground">
				Suggestions come from Hugging Face and show on the Models page. Turning it on adds Models to
				the sidebar; you can turn it off again in Settings.
			</p>

			<Button onclick={showModelsPage} variant="outline">Show suggestions</Button>
		{:else}
			<p class="text-body-sm text-muted-foreground">
				Suggestions come from Hugging Face. Add its MCP server from MCP in the sidebar and they show
				up here.
			</p>
		{/if}
	</div>
{:else if selectedId}
	<div>
		<Button onclick={() => (selectedId = null)} size="sm" variant="ghost">
			<ArrowLeft class="size-icon-md" />

			All models
		</Button>

		<!-- the pane pads itself for Discover's two columns; here it sits flush -->
		<div class="-ml-6 -mt-2">
			<ModelsDiscoverDetailsContainer modelId={selectedId} />
		</div>
	</div>
{:else}
	<div class="space-y-3">
		{#if !audioOnly}
			<SearchInput
				bind:value={searchQuery}
				onInput={handleSearch}
				placeholder="Search Hugging Face"
			/>
		{/if}

		{#if error}
			<div class="flex flex-col items-start gap-2">
				<p class="text-body-sm text-destructive">{error}</p>

				<Button onclick={() => void modelsDiscoverStore.fetch()} size="sm" variant="outline">
					Retry
				</Button>
			</div>
		{:else if !modelsDiscoverStore.loading && !modelsDiscoverStore.searching && models.length === 0}
			<p class="text-body-sm text-muted-foreground">No models found</p>
		{:else}
			<ModelsDiscoverList
				loading={(modelsDiscoverStore.loading && models.length === 0) ||
					modelsDiscoverStore.searching}
				loadingSkeletonRowsCount={5}
				{models}
				onSelect={(id) => (selectedId = id)}
				showBaseModelAvatar
			/>
		{/if}
	</div>
{/if}
