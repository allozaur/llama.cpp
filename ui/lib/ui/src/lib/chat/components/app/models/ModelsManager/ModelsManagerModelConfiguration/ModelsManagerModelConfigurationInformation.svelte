<script lang="ts">
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import {
		ActionIconCopyToClipboard,
		BadgesModality,
		CollapsibleSection
	} from '#lib/chat/components/app/index.ts';
	import {
		modelDraftsFor,
		modelQuantLabel,
		modelSizeLabel,
		resolveModelSize
	} from '#lib/chat/components/app/models/ModelsManager/utils.ts';
	import { HuggingFaceService } from '#lib/chat/services/index.ts';
	import { modelsStore } from '#lib/chat/stores/index.ts';
	import type { ApiLlamaCppServerProps } from '#lib/chat/types/api.js';
	import type { HfModelDetailInfo } from '#lib/chat/types/huggingface.js';
	import type { ModelOption } from '#lib/chat/types/models.js';
	import { formatFileSize, formatNumber, formatParameters } from '#lib/chat/utils/formatters.ts';

	interface Props {
		/** Draft the load settings name, when one is set. */
		draftSetting?: string | null;
		/** Hugging Face details, filled in when discovery is on and the server has none. */
		hub?: HfModelDetailInfo | null;
		option: ModelOption;
		serverProps: ApiLlamaCppServerProps | null | undefined;
	}

	let { draftSetting = null, hub = null, option, serverProps }: Props = $props();

	let quant = $derived(modelQuantLabel(option));
	let size = $derived(modelSizeLabel(option));
	// a GGUF carries the count in its metadata, a transformers repo in its SafeTensors index
	let hubParameters = $derived(HuggingFaceService.parameterCount(hub));
	let resolvedSize = $state<string | null>(null);

	// the router rarely reports a size, the repo tree does
	$effect(() => {
		const target = option;

		let cancelled = false;

		resolvedSize = null;

		void resolveModelSize(target)
			.then((value) => {
				if (!cancelled) resolvedSize = value;
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	});

	// the window a model can take, from the listing or from the Hub
	let contextLabel = $derived(
		option.contextLength
			? `${formatNumber(option.contextLength)} tokens`
			: hub?.gguf?.context_length
				? `${formatNumber(hub.gguf.context_length)} tokens`
				: null
	);
	// the draft a load would speculate with, and any other sidecar on disk
	let drafts = $derived(modelDraftsFor(option, draftSetting));
	let activeDraft = $derived(drafts.find((draft) => draft.active) ?? null);
	let idleDrafts = $derived(drafts.filter((draft) => !draft.active));
	let meta = $derived(option.meta);
	// the server reports these once the model is loaded; the Hub knows them anyway
	let gguf = $derived(hub?.gguf ?? null);
	let modalities = $derived.by(() => {
		void modelsStore.props.cacheVersion;

		return modelsStore.props.getModelModalitiesArray(option.id);
	});
	let rows = $derived([
		{
			isCopyable: true,
			isMono: true,
			label: 'File Path',
			value: serverProps?.model_path ?? null
		},
		{
			label: 'Context Size',
			// the server reports the context it runs with once the model is loaded; until then
			// the listing, or the Hub, still says what the model can take
			value: serverProps
				? `${formatNumber(serverProps.default_generation_settings?.n_ctx ?? 0)} tokens`
				: (contextLabel ?? null)
		},
		{
			label: 'Model Size',
			value: meta?.size ? formatFileSize(meta.size) : (resolvedSize ?? size)
		},
		{
			label: 'Parameters',
			value: meta?.n_params
				? formatParameters(meta.n_params)
				: (option.parsedId?.params ?? (hubParameters ? formatParameters(hubParameters) : null))
		},
		{ label: 'Embedding Size', value: meta?.n_embd ? formatNumber(meta.n_embd) : null },
		{
			label: 'Vocabulary Size',
			value: meta?.n_vocab ? `${formatNumber(meta.n_vocab)} tokens` : null
		},
		{ isBadge: true, label: 'Quantization', value: quant },
		{
			isBadge: true,
			label: 'Architecture',
			value: (option.meta?.architecture as string) ?? gguf?.architecture ?? null
		},
		...(activeDraft
			? [
					{ isBadge: true, label: 'Draft sidecar', value: activeDraft.kind },
					{
						isCopyable: true,
						label: 'Draft model',
						value: activeDraft.model ?? option.model.split(':')[0]
					},
					{ isBadge: true, label: 'Draft quant', value: activeDraft.quant }
				]
			: []),
		{
			isBadge: true,
			label: 'Other sidecars',
			value: idleDrafts.length > 0 ? idleDrafts.map((draft) => draft.kind).join(', ') : null
		},
		{
			label: 'Parallel Slots',
			value: serverProps?.total_slots != null ? String(serverProps.total_slots) : null
		},
		{ isMono: true, label: 'Build Info', value: serverProps?.build_info ?? null }
	] satisfies Array<{
		isBadge?: boolean;
		isCopyable?: boolean;
		isMono?: boolean;
		label: string;
		value: string | null;
	}>);

	// rows without a value say nothing; a loaded model fills the rest in from /props
	let visibleRows = $derived(rows.filter((row) => row.value !== null));

	const sectionTrigger = 'flex w-full cursor-pointer items-center gap-2 py-2 text-left';
</script>

<div class="space-y-0">
	<div class="flex items-center gap-3 border-b border-divider py-2.5">
		<span class="text-body-sm text-muted-foreground">Model</span>

		<span class="ml-auto flex min-w-0 flex-1 items-center gap-2">
			<span class="min-w-0 flex-1 overflow-x-auto font-mono text-caption whitespace-nowrap">
				{option.model}
			</span>

			<ActionIconCopyToClipboard
				ariaLabel="Copy model name to clipboard"
				canCopy
				text={option.model}
			/>
		</span>
	</div>

	{#each visibleRows as row (row.label)}
		<div class="flex items-center gap-3 border-b border-divider py-2.5 last:border-b-0">
			<span class="text-body-sm text-muted-foreground">{row.label}</span>

			<span class="ml-auto flex min-w-0 items-center gap-2 {row.isCopyable ? 'flex-1' : ''}">
				{#if row.value === null}
					<span class="text-muted-foreground">—</span>
				{:else}
					<span
						class={[
							'min-w-0',
							// a copyable value scrolls instead of clipping, the icon stays put
							row.isCopyable ? 'flex-1 overflow-x-auto whitespace-nowrap' : 'truncate',
							row.isBadge ? '' : 'text-body-sm',
							row.isMono ? 'font-mono text-caption' : ''
						]}
					>
						{#if row.isBadge}
							<Badge class="h-5 px-1.5 text-caption-sm" variant="secondary">{row.value}</Badge>
						{:else}
							{row.value}
						{/if}
					</span>

					{#if row.isCopyable}
						<ActionIconCopyToClipboard
							ariaLabel="Copy value to clipboard"
							canCopy
							text={row.value}
						/>
					{/if}
				{/if}
			</span>
		</div>
	{/each}

	{#if visibleRows.length === 0}
		<p class="py-2.5 text-body-sm text-muted-foreground">
			The model reports its metadata once it is loaded.
		</p>
	{/if}

	{#if modalities.length > 0}
		<div class="flex items-center gap-3 border-b border-divider py-2.5 last:border-b-0">
			<span class="text-body-sm text-muted-foreground">Modalities</span>

			<span class="ml-auto flex flex-wrap gap-1"><BadgesModality {modalities} /></span>
		</div>
	{/if}
</div>

{#if !serverProps}
	<p class="pt-2 text-caption text-muted-foreground">
		/props values - file path, slots, build info - appear once the model is loaded. Reading this
		page never loads a model.
	</p>
{/if}

<div class="mt-4">
	<CollapsibleSection triggerClass={sectionTrigger}>
		{#snippet trigger()}
			<span class="text-label">Chat Template</span>
		{/snippet}

		<pre
			class="mt-1 rounded-md bg-muted/50 p-2 text-caption whitespace-pre-wrap">{serverProps?.chat_template ??
				gguf?.chat_template ??
				'Shown once the model is loaded.'}</pre>
	</CollapsibleSection>
</div>
