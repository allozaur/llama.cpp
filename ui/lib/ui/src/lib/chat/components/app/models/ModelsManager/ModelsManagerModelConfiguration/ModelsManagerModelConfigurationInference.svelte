<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { Textarea } from '@ggml-org/llama-ui/ui/textarea';
	import { Braces, SlidersHorizontal, X } from '@lucide/svelte';
	import { CollapsibleSection } from '#lib/chat/components/app/index.ts';
	import type {
		ModelOverride,
		ModelSamplingValue
	} from '#lib/chat/components/app/models/ModelsManager/utils.ts';
	import { MODEL_SAMPLING_FIELD_GROUPS, SETTINGS_KEYS } from '#lib/chat/constants/index.ts';
	import { SettingsFieldType } from '#lib/chat/enums/index.ts';
	import type { SettingsFieldConfig } from '#lib/chat/types/index.ts';

	interface Props {
		/** The server's own sampling defaults for the model, shown while a field is empty. */
		defaults?: Record<string, unknown>;
		draft: ModelOverride;
		onChange: (draft: ModelOverride) => void;
		onReset: () => void;
		onSave: () => void;
	}

	let { defaults, draft, onChange, onReset, onSave }: Props = $props();

	/** Decimals a server default is shown with. */
	const DEFAULT_DECIMALS = 4;

	const TEXT = {
		DEFAULT: 'Default',
		SAMPLING_HINT: "Leave a field empty to use the server's default for this model."
	} as const;

	let stopDraft = $state('');
	let stopStrings = $derived(draft.stopStrings ?? []);

	/** Sets a sampling parameter, or clears it so the server's default applies again. */
	function setSampling(key: string, value: ModelSamplingValue | undefined): void {
		const sampling = { ...draft.sampling };

		if (value === undefined || value === '') delete sampling[key];
		else sampling[key] = value;

		onChange({ ...draft, sampling });
	}

	/** What a field shows while empty: the server's default for the model, when it is known. */
	function placeholderFor(key: string): string {
		const value = defaults?.[key];

		// the server reports single-precision floats: 0.95 arrives as 0.949999988
		if (typeof value === 'number') return String(Number(value.toFixed(DEFAULT_DECIMALS)));

		return typeof value === 'string' && value ? value : TEXT.DEFAULT;
	}

	function addStopString(): void {
		const value = stopDraft.trim();

		if (!value) return;

		onChange({ ...draft, stopStrings: [...stopStrings, value] });
		stopDraft = '';
	}

	function removeStopString(value: string): void {
		onChange({ ...draft, stopStrings: stopStrings.filter((s) => s !== value) });
	}

	const rowClass = 'flex items-center gap-3 py-2';
	const sectionTrigger = 'flex w-full cursor-pointer items-center gap-2 py-2 text-left';
</script>

{#snippet samplingField(field: SettingsFieldConfig)}
	{@const value = draft.sampling?.[field.key]}

	<label class={rowClass} title={field.help}>
		<span class="min-w-0 flex-1 text-body-sm">{field.label}</span>

		{#if field.type === SettingsFieldType.CHECKBOX}
			<Switch
				checked={value === true}
				onCheckedChange={(checked) => setSampling(field.key, checked === true ? true : undefined)}
			/>
		{:else if field.key === SETTINGS_KEYS.SAMPLERS}
			<Input
				class="h-8 w-40 text-body-sm"
				oninput={(event) => setSampling(field.key, event.currentTarget.value.trim())}
				placeholder={placeholderFor(field.key)}
				value={value ?? ''}
			/>
		{:else}
			<Input
				class="h-8 w-24 text-right text-body-sm"
				oninput={(event) => {
					const text = event.currentTarget.value;

					setSampling(field.key, text === '' ? undefined : Number(text));
				}}
				placeholder={placeholderFor(field.key)}
				step="any"
				type="number"
				value={value ?? ''}
			/>
		{/if}
	</label>
{/snippet}

<div>
	<!-- every sampling parameter, as Settings used to list them: empty leaves the server's default -->
	{#each MODEL_SAMPLING_FIELD_GROUPS as group, index (group.title)}
		<CollapsibleSection defaultOpen={index === 0} triggerClass={sectionTrigger}>
			{#snippet trigger()}
				<SlidersHorizontal class="size-3.5 text-muted-foreground" />

				<span class="text-body-sm font-medium">{group.title}</span>
			{/snippet}

			<div class="pt-1">
				{#if index === 0}
					<p class="pb-1 text-caption text-muted-foreground">{TEXT.SAMPLING_HINT}</p>
				{/if}

				{#each group.fields as field (field.key)}
					{@render samplingField(field)}
				{/each}
			</div>
		</CollapsibleSection>
	{/each}

	<CollapsibleSection triggerClass={sectionTrigger}>
		{#snippet trigger()}
			<span class="text-body-sm font-medium">Stop strings</span>
		{/snippet}

		<div class="space-y-2 pt-1">
			{#if stopStrings.length > 0}
				<div class="flex flex-wrap gap-1.5">
					{#each stopStrings as value (value)}
						<button
							class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2 py-0.5 text-caption"
							onclick={() => removeStopString(value)}
							type="button"
						>
							{value}

							<X class="size-3" />
						</button>
					{/each}
				</div>
			{/if}

			<Input
				bind:value={stopDraft}
				class="h-9 text-body-sm"
				onkeydown={(event) => {
					if (event.key === 'Enter') {
						event.preventDefault();
						addStopString();
					}
				}}
				placeholder="Enter a string and press Enter"
			/>
		</div>
	</CollapsibleSection>

	<CollapsibleSection triggerClass={sectionTrigger}>
		{#snippet trigger()}
			<Braces class="size-3.5 text-muted-foreground" />

			<span class="text-body-sm font-medium">Structured output</span>
		{/snippet}

		<div class="space-y-2 pt-1">
			<div class={rowClass}>
				<span class="text-body-sm">Enabled</span>

				<Switch
					checked={draft.structuredOutput?.enabled ?? false}
					class="ml-auto"
					onCheckedChange={(checked) =>
						onChange({
							...draft,
							structuredOutput: {
								enabled: checked === true,
								schema: draft.structuredOutput?.schema ?? ''
							}
						})}
				/>
			</div>

			<Textarea
				class="min-h-20 font-mono text-caption"
				disabled={!draft.structuredOutput?.enabled}
				oninput={(event) =>
					onChange({
						...draft,
						structuredOutput: {
							enabled: draft.structuredOutput?.enabled ?? false,
							schema: event.currentTarget.value
						}
					})}
				placeholder={'{ }'}
				value={draft.structuredOutput?.schema ?? ''}
			/>
		</div>
	</CollapsibleSection>
</div>

<div class="flex justify-end gap-2 pt-4">
	<Button onclick={onReset} variant="ghost">Reset</Button>

	<Button onclick={onSave}>Save</Button>
</div>
