<script lang="ts">
	import { ModelDownloadProgressBar } from '@ggml-org/llama-ui/models';
	import { Database, Heart, MoreHorizontal, ScrollText } from '@lucide/svelte';
	import { DropdownMenuActions } from '#lib/components/app/index.ts';
	import {
		ModelAvatar,
		ModelCapabilities,
		ModelCard,
		ModelContext,
		ModelDraftSubline,
		ModelId
	} from '#lib/components/app/models/index.ts';
	import ModelCardStat from '#lib/components/app/models/ModelCardStat.svelte';
	import ModelsManagerStatusCell from '#lib/components/app/models/ModelsManager/ModelsManagerStatusCell.svelte';
	import { modelRowActions } from '#lib/components/app/models/ModelsManager/row-actions.ts';
	import {
		configuredContext,
		downloadProgressFor,
		modelSizeLabel,
		resolveModelSize
	} from '#lib/components/app/models/ModelsManager/utils.ts';
	import { MODEL_CARD_STATS_CLASS } from '#lib/constants/index.ts';
	import { ModelRowDownloadState } from '#lib/enums/index.ts';
	import { modelsStore } from '#lib/stores/index.ts';
	import type { ModelOption, ModelSidecarBadge } from '#lib/types/models.js';
	import { repoOf } from '#lib/utils/index.ts';

	interface Props {
		isFavorite: (option: ModelOption) => boolean;
		option: ModelOption;
		onDelete: (option: ModelOption) => void;
		onSelect: (option: ModelOption) => void;
		selected: boolean;
		/** Draft sidecars already on disk, when the card stands for a download. */
		sidecarBadges?: ModelSidecarBadge[];
	}

	let { isFavorite, onDelete, onSelect, option, selected, sidecarBadges }: Props = $props();

	let favorite = $derived(isFavorite(option));
	let isHidden = $derived(modelsStore.isHidden(option.id));
	// the repo the model comes from, under its name
	let repo = $derived(repoOf(option.model));
	let size = $state<string | null>(null);

	// the router rarely reports a size; the repo tree does, for installs that use the Hub
	$effect(() => {
		const target = option;

		let cancelled = false;

		size = modelSizeLabel(target);

		void resolveModelSize(target)
			.then((value) => {
				if (!cancelled) size = value;
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	});

	// live while the download runs, frozen while it is paused
	let downloadProgress = $derived(downloadProgressFor(option.model));
	// a tracked download takes over the status control while it runs
	let download = $derived(
		modelsStore.status.isDownloadPaused(option.model)
			? ModelRowDownloadState.PAUSED
			: modelsStore.status.isDownloadInProgress(option.model)
				? ModelRowDownloadState.DOWNLOADING
				: null
	);
</script>

<ModelCard
	dimmed={isHidden}
	onSelect={() => onSelect(option)}
	pressed={download ? undefined : selected}
	{selected}
	tooltip={option.model}
>
	{#snippet avatar()}
		<!-- the details header's geometry: base org, quant org badge -->
		<ModelAvatar {option} showBaseModelAvatar size="size-9" />
	{/snippet}

	{#snippet title()}
		<span class="flex min-w-0 items-start gap-1.5">
			<ModelId
				aliases={option.aliases}
				class="min-w-0 flex-1"
				draftSidecars={option.draftSidecars}
				hideCapabilities
				hideModalities
				hideOrgName
				modalities={option.modalities}
				modelId={option.model}
				stackId
				tags={option.tags}
			/>

			{#if favorite}
				<!-- the heart is decorative, the text beside it carries the state -->
				<Heart aria-hidden="true" class="mt-1 size-3.5 shrink-0 text-rose-500" />

				<span class="sr-only">favorited</span>
			{/if}
		</span>
	{/snippet}

	{#snippet actions()}
		<DropdownMenuActions
			actions={modelRowActions(option, favorite, isHidden, onDelete, download)}
			align="end"
			triggerIcon={MoreHorizontal}
			triggerTooltip="Model actions"
		/>
	{/snippet}

	<p class="truncate font-mono text-caption text-muted-foreground">{repo}</p>

	<!-- what the model can do, each named beside its icon -->
	<ModelCapabilities asLabels {option} />

	{#if sidecarBadges?.length}
		<div class="flex w-fit flex-col">
			{#each sidecarBadges as badge (badge.repo + ':' + badge.kind + ':' + (badge.quant ?? ''))}
				<ModelDraftSubline
					connectorClass="ml-4"
					kind={badge.kind}
					quant={badge.quant}
					state={ModelRowDownloadState.DOWNLOADED}
				/>
			{/each}
		</div>
	{/if}

	{#snippet footer()}
		<span class={MODEL_CARD_STATS_CLASS}>
			<ModelCardStat icon={ScrollText} label="Context length">
				<ModelContext
					class="text-caption"
					configured={configuredContext(option)}
					hideUnit
					{option}
				/>
			</ModelCardStat>

			{#if size}
				<ModelCardStat icon={Database} label="Size on disk">{size}</ModelCardStat>
			{/if}
		</span>
	{/snippet}

	{#snippet footerEnd()}
		<ModelsManagerStatusCell {download} {option} />
	{/snippet}

	{#snippet overlay()}
		{#if download}
			<ModelDownloadProgressBar
				downloadedBytes={downloadProgress?.downloadedBytes ?? 0}
				overlay
				totalBytes={downloadProgress?.totalBytes ?? 0}
			/>
		{/if}
	{/snippet}
</ModelCard>
