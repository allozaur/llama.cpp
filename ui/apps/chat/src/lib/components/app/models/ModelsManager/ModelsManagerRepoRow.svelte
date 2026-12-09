<script lang="ts">
	import ModelAvatar from '../ModelAvatar.svelte';
	import ModelCapabilities from '../ModelCapabilities.svelte';
	import ModelContext from '../ModelContext.svelte';
	import ModelId from '../ModelId.svelte';
	import type { ModelQuantGroup } from './utils';
	import { configuredContext } from './utils';
	import { ChevronDown, ChevronUp } from '@lucide/svelte';
	import {
		MODEL_ROW_GRID_CLASS,
		MODEL_ROW_META_CLASS,
		MODEL_ROW_TRAILING_CELL_CLASS
	} from '#lib/constants/index.ts';
	import { KeyboardKey, ModelGroupKind } from '#lib/enums/index.ts';
	import { deviceStore, modelsStore } from '#lib/stores/index.ts';

	interface Props {
		entry: ModelQuantGroup;
		expanded: boolean;
		onToggle: () => void;
		/** The base organization's avatar, for a repo no family heading stands over. */
		baseOrgAvatar?: boolean;
		/** Leave the organization's name out of the id, its family heading carrying it. */
		hideOrgName?: boolean;
		/** Left padding in px, from the nesting depth. */
		indent?: number;
	}

	let {
		baseOrgAvatar,
		entry,
		expanded,
		hideOrgName = false,
		indent = 0,
		onToggle
	}: Props = $props();

	let serverCount = $derived(new Set(entry.quants.map((option) => option.serverId ?? '')).size);
	let groupLabel = $derived(
		entry.kind === ModelGroupKind.SERVERS
			? `${serverCount} server${serverCount === 1 ? '' : 's'}`
			: entry.kind === ModelGroupKind.VARIANTS
				? `${entry.quants.length} variants`
				: `${entry.quants.length} quants available`
	);
	let anyLoaded = $derived(entry.quants.some((quant) => modelsStore.isModelRunning(quant.model)));
	// a repo row stands for its quants, so it reports what they agree on
	let contextSource = $derived(entry.quants.find((quant) => quant.contextLength) ?? entry.base);
	let mediaSource = $derived(entry.quants.find((quant) => quant.modalities) ?? entry.base);

	function handleKeydown(event: KeyboardEvent): void {
		if (event.key === KeyboardKey.SPACE) event.preventDefault();

		if (event.key === KeyboardKey.ENTER || event.key === KeyboardKey.SPACE) onToggle();
	}
</script>

<div
	class={[
		MODEL_ROW_GRID_CLASS,
		'relative cursor-pointer rounded-md px-2 py-2.5 transition hover:bg-muted/40 max-md:px-3 max-md:py-3.5'
	]}
	onclick={onToggle}
	onkeydown={handleKeydown}
	role="button"
	tabindex="0"
>
	<span class="flex min-w-0 items-center gap-3 max-md:pr-9" style="padding-left: {indent}px">
		<ModelAvatar option={entry.base} showBaseModelAvatar={baseOrgAvatar} size="size-9" />

		<span class="min-w-0">
			<span class="flex min-w-0 items-center gap-1.25">
				<ModelId
					aliases={entry.base.aliases}
					class="min-w-0"
					hideCapabilities
					hideModalities
					{hideOrgName}
					hideQuantization
					modalities={mediaSource.modalities}
					modelId={entry.base.model}
					tags={entry.base.tags}
					title={entry.base.model}
				/>

				<ModelCapabilities hideModalities={deviceStore.isMobile} option={entry.base} />
			</span>

			<span class={MODEL_ROW_META_CLASS}>
				{groupLabel}

				<span aria-hidden="true">·</span>

				<ModelContext
					class="text-caption"
					configured={configuredContext(contextSource)}
					option={contextSource}
				/>
			</span>
		</span>
	</span>

	<span class="justify-self-center max-md:hidden">
		<span
			class="block size-2.5 rounded-full {anyLoaded
				? 'status-lamp orb-success'
				: 'border border-muted-foreground/50'}"
		></span>
	</span>

	<span class="flex justify-center {MODEL_ROW_TRAILING_CELL_CLASS}">
		{#if expanded}
			<ChevronUp class="size-icon-sm text-muted-foreground" />
		{:else}
			<ChevronDown class="size-icon-sm text-muted-foreground" />
		{/if}
	</span>
</div>
