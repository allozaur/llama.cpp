<script lang="ts">
	import ModelCard from '../ModelCard.svelte';
	import ModelCardStat from '../ModelCardStat.svelte';
	import ModelOrgAvatar from '../ModelOrgAvatar.svelte';
	import { ModelCapabilityIcons } from '@ggml-org/llama-ui/models';
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import { Database, Download, ScrollText } from '@lucide/svelte';
	import {
		MODEL_BADGE_CLASS,
		MODEL_CARD_STATS_CLASS,
		MODEL_VARIANT_BADGE_CLASS
	} from '#lib/constants/index.ts';
	import { useHubModelSummary } from '#lib/hooks/use-hub-model-summary.svelte.ts';
	import { HuggingFaceService } from '#lib/services/index.ts';
	import { ModelsService } from '#lib/services/models.service.ts';
	import { modelsDiscoverStore, modelsStore } from '#lib/stores/index.ts';
	import type { HfModelInfo } from '#lib/types/huggingface.js';
	import { formatContextLength } from '#lib/utils/formatters.ts';
	import { repoOf } from '#lib/utils/index.ts';

	interface Props {
		model: HfModelInfo;
		active?: boolean;
		class?: string;
		onSelect?: (modelId: string) => void;
	}

	let { active = false, class: className = '', model, onSelect }: Props = $props();

	// the card names the model the repo quantizes, the way the details pane does
	const summary = useHubModelSummary(
		() => model,
		() => true
	);

	let parsed = $derived(ModelsService.parseModelId(model.id));
	let description = $derived(modelsDiscoverStore.descriptionFor(model.id));
	let released = $derived(modelsDiscoverStore.releasedFor(model.id));

	// the tags a local model's card carries under its name: the size, then the drafts
	let params = $derived(
		parsed.params && `${parsed.params}${parsed.activatedParams ? `-${parsed.activatedParams}` : ''}`
	);

	// quants of this repo the server already has
	let localModels = $derived(
		modelsStore.models.filter((option) => repoOf(option.model) === model.id)
	);
	let isLoaded = $derived(localModels.some((option) => modelsStore.isModelLoaded(option.model)));
</script>

<ModelCard
	class={className}
	onSelect={() => onSelect?.(model.id)}
	pressed={active}
	selected={active}
	tooltip={model.id}
>
	{#snippet avatar()}
		<!-- the details header's geometry: base org, quant org badge -->
		<ModelOrgAvatar org={summary.avatarOrg} quantOrg={summary.org} />
	{/snippet}

	{#snippet title()}
		<span class="flex min-w-0 flex-col gap-1">
			<span class="truncate font-medium">{parsed.modelName ?? model.id}</span>

			{#if params || summary.draftKinds.length > 0}
				<span class="flex min-w-0 flex-wrap items-center gap-1">
					{#if params}
						<span class={MODEL_BADGE_CLASS}>{params}</span>
					{/if}

					{#each summary.draftKinds as kind (kind)}
						<span class={MODEL_VARIANT_BADGE_CLASS} title="{kind.toUpperCase()} draft model">
							{kind}
						</span>
					{/each}
				</span>
			{/if}
		</span>
	{/snippet}

	<p class="truncate font-mono text-caption text-muted-foreground">{model.id}</p>

	{#if description}
		<p class="line-clamp-2 text-body-sm text-pretty text-muted-foreground">
			{description}
		</p>
	{/if}

	<!-- what the model can do, each named beside its icon -->
	<ModelCapabilityIcons
		asLabels
		modalities={summary.modalities}
		supportsThinking={summary.supportsThinking}
		supportsToolUse={summary.supportsToolUse}
	/>

	{#snippet footer()}
		<span class={MODEL_CARD_STATS_CLASS}>
			{#if summary.contextLength}
				<ModelCardStat icon={ScrollText} label="Context length">
					{formatContextLength([summary.contextLength], false)}
				</ModelCardStat>
			{/if}

			{#if summary.sizeRange}
				<ModelCardStat icon={Database} label="Download size">
					{HuggingFaceService.formatSizeRange(summary.sizeRange.min, summary.sizeRange.max)}
				</ModelCardStat>
			{/if}
		</span>
	{/snippet}

	<!-- a model the server already has says so; a catalog family dates itself, any other
	     repo shows how often it is pulled -->
	{#snippet footerEnd()}
		{#if localModels.length > 0}
			<Badge
				class="font-normal {isLoaded
					? 'border-transparent bg-green-500/15 text-green-700 dark:text-green-400'
					: ''}"
				variant="secondary"
			>
				{isLoaded ? 'Loaded' : 'Downloaded'}
			</Badge>
		{:else if released}
			<span class="text-muted-foreground tabular-nums" title="Released">{released}</span>
		{:else}
			<span class="text-muted-foreground">
				<ModelCardStat icon={Download} label="Downloads">
					{HuggingFaceService.formatDownloads(model.downloads)}
				</ModelCardStat>
			</span>
		{/if}
	{/snippet}
</ModelCard>
