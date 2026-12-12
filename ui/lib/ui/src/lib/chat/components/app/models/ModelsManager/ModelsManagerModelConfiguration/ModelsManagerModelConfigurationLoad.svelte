<script lang="ts">
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { Info, ListOrdered, Lock } from '@lucide/svelte';
	import { CollapsibleSection } from '#lib/chat/components/app/index.ts';
	import type { ModelOverride } from '#lib/chat/components/app/models/ModelsManager/utils.ts';
	import { Slider } from '#lib/chat/components/ui/slider/index.ts';
	import { LOAD_DEFAULTS, SPECULATIVE_OPTIONS } from '#lib/chat/constants/index.ts';
	import type { ModelLoadProgress } from '#lib/chat/types/models.js';
	import { formatParameters } from '#lib/chat/utils/index.ts';

	interface Props {
		contextMax: number;
		draft: ModelOverride;
		loadProgress: ModelLoadProgress | null;
		/** The context length the server's configuration fixes, or null when it can be set here. */
		lockedContextLength: number | null;
		onChange: (draft: ModelOverride) => void;
		onReset: () => void;
		onSave: () => void;
	}

	let { contextMax, draft, loadProgress, lockedContextLength, onChange, onReset, onSave }: Props =
		$props();

	let load = $derived({ ...LOAD_DEFAULTS, ...draft.load });
	// 0 leaves the window to llama-server, which picks it when the model loads
	let contextLength = $derived(lockedContextLength ?? draft.load?.contextLength ?? 0);
	let isContextLocked = $derived(lockedContextLength !== null);

	function patchLoad(patch: Partial<typeof load>): void {
		onChange({ ...draft, load: { ...draft.load, ...patch } });
	}

	const TEXT = {
		AUTO: 'Auto',
		CONTEXT_AUTO: 'Picked automatically when the model loads. Set a value to override it.',
		CONTEXT_LOCKED:
			'Set by the server (its models preset or command line), so it cannot be changed here.'
	} as const;

	const rowClass = 'flex items-center gap-3 py-2';
	const sectionTrigger = 'flex w-full cursor-pointer items-center gap-2 py-2 text-left';
</script>

{#snippet numberInput(
	value: number,
	onInput: (value: number) => void,
	options: { disabled?: boolean; placeholder?: string } = {}
)}
	<Input
		class="h-8 w-24 text-right text-body-sm"
		disabled={options.disabled}
		min="0"
		oninput={(event) => onInput(Number(event.currentTarget.value) || 0)}
		placeholder={options.placeholder}
		type="number"
		value={value || (options.placeholder ? '' : value)}
	/>
{/snippet}

<p class="pb-2 text-body-sm font-medium text-muted-foreground">Context and offload</p>

<div class="space-y-4">
	<div class="space-y-1.5">
		<div class="flex items-center gap-2">
			<span class="flex items-center gap-1.5 text-body-sm">
				Context Length

				{#if isContextLocked}
					<Lock class="size-icon-xs text-muted-foreground" />
				{/if}
			</span>

			<span class="ml-auto">
				{@render numberInput(contextLength, (value) => patchLoad({ contextLength: value }), {
					disabled: isContextLocked,
					placeholder: TEXT.AUTO
				})}
			</span>
		</div>

		<p class="text-caption text-muted-foreground">
			{isContextLocked ? TEXT.CONTEXT_LOCKED : TEXT.CONTEXT_AUTO}
		</p>

		<p class="text-caption text-muted-foreground">
			Model supports up to
			<Badge class="h-5 px-1.5 text-caption-sm" variant="secondary">
				{formatParameters(contextMax)}
			</Badge>
			tokens
		</p>

		<Slider
			disabled={isContextLocked}
			max={contextMax}
			onValueChange={(next: number) => patchLoad({ contextLength: next })}
			step={512}
			type="single"
			value={contextLength}
		/>
	</div>

	<div class="space-y-1.5">
		<div class="flex items-center gap-2">
			<span class="text-body-sm">
				GPU Offload <span class="text-muted-foreground">(layers)</span>
			</span>

			<span class="ml-auto">
				{@render numberInput(load.gpuOffload, (value) => patchLoad({ gpuOffload: value }))}
			</span>
		</div>

		<Slider
			max={200}
			onValueChange={(next: number) => patchLoad({ gpuOffload: next })}
			step={1}
			type="single"
			value={load.gpuOffload}
		/>
	</div>
</div>

<div class="mt-4">
	<CollapsibleSection triggerClass={sectionTrigger}>
		{#snippet trigger()}
			<ListOrdered class="size-3.5 text-muted-foreground" />

			<span class="text-body-sm font-medium">Advanced load params</span>
		{/snippet}

		<div class="pt-1">
			<div class={rowClass}>
				<span class="text-body-sm">CPU Thread Pool Size</span>

				<span class="ml-auto">
					{@render numberInput(load.cpuThreads, (value) => patchLoad({ cpuThreads: value }))}
				</span>
			</div>

			<div class={rowClass}>
				<span class="text-body-sm">Evaluation Batch Size</span>

				<span class="ml-auto">
					{@render numberInput(load.batchSize, (value) => patchLoad({ batchSize: value }))}
				</span>
			</div>

			<div class={rowClass}>
				<span class="text-body-sm">Physical Batch Size</span>

				<span class="ml-auto">
					{@render numberInput(load.ubatchSize, (value) => patchLoad({ ubatchSize: value }))}
				</span>
			</div>

			<div class={rowClass}>
				<span class="text-body-sm">Flash Attention</span>

				<Switch
					checked={load.flashAttention}
					class="ml-auto"
					onCheckedChange={(checked) => patchLoad({ flashAttention: checked === true })}
				/>
			</div>

			<div class={rowClass}>
				<span class="text-body-sm">Keep Model in Memory</span>

				<Switch
					checked={load.keepInMemory}
					class="ml-auto"
					onCheckedChange={(checked) => patchLoad({ keepInMemory: checked === true })}
				/>
			</div>

			<div class={rowClass}>
				<span class="text-body-sm">Try mmap()</span>

				<Switch
					checked={load.useMmap}
					class="ml-auto"
					onCheckedChange={(checked) => patchLoad({ useMmap: checked === true })}
				/>
			</div>

			<div class={rowClass}>
				<span class="text-body-sm">Speculative Decoding</span>

				<select
					class="ml-auto h-8 cursor-pointer rounded-md border border-input bg-transparent px-2 text-body-sm capitalize"
					onchange={(event) => patchLoad({ speculativeDecoding: event.currentTarget.value })}
					value={load.speculativeDecoding}
				>
					{#each SPECULATIVE_OPTIONS as value (value)}
						<option {value}>{value.replace('-', ' ')}</option>
					{/each}
				</select>
			</div>
		</div>
	</CollapsibleSection>
</div>

<div
	class="mt-4 flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-caption text-muted-foreground"
>
	<Info class="mt-0.5 size-3.5 shrink-0" />

	<p>Changes apply on next load - eject and re-load to pick them up.</p>
</div>

{#if loadProgress}
	<p class="pt-2 text-caption text-muted-foreground">
		Loading: {loadProgress.current}
		{Math.round(loadProgress.value * 100)}%
	</p>
{/if}

<div class="flex justify-end gap-2 pt-4">
	<Button onclick={onReset} variant="ghost">Reset</Button>

	<Button onclick={onSave}>Save</Button>
</div>
