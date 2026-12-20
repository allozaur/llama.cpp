<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import * as ToggleGroup from '@ggml-org/llama-ui/ui/toggle-group';
	import { Check, LoaderCircle } from '@lucide/svelte';
	import { REMOTE_CONTROL_TEXT, REMOTE_REACH_OPTIONS, SWITCH_SIZE } from '#lib/constants/index.ts';
	import { RemoteReach } from '#lib/enums/index.ts';
	import { deviceStore } from '#lib/stores/device.svelte.ts';
	import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { onMount } from 'svelte';

	interface Props {
		/** Compact toggle and 2-way scope picker for the side panel. */
		compact?: boolean;
		/** Called after the server restarts on the newly selected reach. */
		onChange?: (reach: RemoteReach) => void;
	}

	let { compact = false, onChange }: Props = $props();

	onMount(() => void remoteControl.loadReach());

	const current = $derived(remoteControl.changing ?? remoteControl.reach?.reach);
	const enabled = $derived(current === RemoteReach.TAILSCALE || current === RemoteReach.NETWORK);
	const hasTailscale = $derived(!!remoteControl.reach?.tailscale);
	const locked = $derived(remoteControl.reach?.canChange === false);
	const isChanging = $derived(!!remoteControl.changing);
	const lanSummary = $derived(remoteControl.reach?.lan.join(', ') ?? '');

	function available(value: RemoteReach) {
		return !locked && (value !== RemoteReach.TAILSCALE || hasTailscale);
	}

	async function pick(value: RemoteReach) {
		if (value === current || !available(value)) return;

		if (await remoteControl.setReach(value)) onChange?.(value);
	}

	function toggleEnabled(next: boolean) {
		if (locked || isChanging) return;

		const target = next ? remoteControl.defaultEnabledReach : RemoteReach.LOCAL;

		void pick(target);
	}
</script>

{#if !remoteControl.hasAppBridge}
	<p class="text-caption text-muted-foreground">{REMOTE_CONTROL_TEXT.BROWSER_HINT}</p>
{:else if compact}
	<div class="flex flex-col gap-2">
		<label class="flex items-center justify-between gap-2 py-0.5">
			<span class="min-w-0 truncate text-body-sm">{REMOTE_CONTROL_TEXT.ENABLE_LABEL}</span>

			<span class="flex shrink-0 items-center gap-1.5">
				{#if isChanging}
					<LoaderCircle class="size-3.5 animate-spin text-muted-foreground" />
				{/if}

				<Switch
					bind:checked={() => enabled, (next) => toggleEnabled(next)}
					disabled={locked || isChanging}
					size={deviceStore.isMobile ? SWITCH_SIZE.TOUCH : SWITCH_SIZE.DENSE}
				/>
			</span>
		</label>

		{#if enabled}
			{#if hasTailscale}
				<ToggleGroup.Root
					aria-label={REMOTE_CONTROL_TEXT.REACH_TITLE}
					class="grid w-full grid-cols-2"
					disabled={locked || isChanging}
					onValueChange={(value) => value && void pick(value as RemoteReach)}
					type="single"
					value={current}
				>
					{#each REMOTE_REACH_OPTIONS as option (option.value)}
						<ToggleGroup.Item
							class="gap-1 px-2 text-caption"
							disabled={!available(option.value)}
							title={option.description}
							value={option.value}
						>
							{#if remoteControl.changing === option.value}
								<LoaderCircle class="size-3 shrink-0 animate-spin" />
							{/if}

							<span class="truncate">{option.short}</span>
						</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			{:else}
				<p class="text-caption text-muted-foreground">
					{lanSummary
						? `${REMOTE_CONTROL_TEXT.LAN_ONLY_LABEL} · ${lanSummary}`
						: REMOTE_CONTROL_TEXT.LAN_ONLY_LABEL}
				</p>
			{/if}
		{:else if current === RemoteReach.LOCAL}
			<p class="text-caption text-muted-foreground">
				{REMOTE_CONTROL_TEXT.ENABLE_DESCRIPTION_OFF}
			</p>
		{/if}

		{#if isChanging}
			<p class="text-caption text-muted-foreground" role="status">
				{REMOTE_CONTROL_TEXT.RESTARTING}
			</p>
		{:else if locked}
			<p class="text-caption text-muted-foreground">
				{REMOTE_CONTROL_TEXT.SHARED_SERVICE_HINT}
			</p>
		{/if}
	</div>
{:else}
	<InsetList title={REMOTE_CONTROL_TEXT.REACH_TITLE}>
		<InsetListRow as="div" bodyClass="gap-3">
			<span class="flex flex-1 flex-col gap-0.5 py-3">
				<span>{REMOTE_CONTROL_TEXT.ENABLE_LABEL}</span>

				<span class="text-caption text-muted-foreground">
					{enabled
						? REMOTE_CONTROL_TEXT.ENABLE_DESCRIPTION_ON
						: REMOTE_CONTROL_TEXT.ENABLE_DESCRIPTION_OFF}
				</span>
			</span>

			<span class="flex shrink-0 items-center gap-2">
				{#if isChanging}
					<LoaderCircle class="size-4 animate-spin text-muted-foreground" />
				{/if}

				<Switch
					bind:checked={() => enabled, (next) => toggleEnabled(next)}
					disabled={locked || isChanging}
				/>
			</span>
		</InsetListRow>

		{#if enabled}
			{#if hasTailscale}
				{#each REMOTE_REACH_OPTIONS as option (option.value)}
					{@const selected = current === option.value}

					<InsetListRow
						aria-pressed={selected}
						bodyClass="gap-3"
						disabled={!available(option.value) || isChanging}
						onclick={() => void pick(option.value)}
					>
						<span class="flex flex-1 flex-col gap-0.5 py-3">
							<span>{option.label}</span>

							<span class="text-caption text-muted-foreground">
								{option.value === RemoteReach.TAILSCALE && remoteControl.reach?.tailscale
									? `${option.description} ${remoteControl.reach.tailscale}`
									: option.description}
							</span>
						</span>

						{#if remoteControl.changing === option.value}
							<LoaderCircle class="size-4 shrink-0 animate-spin text-muted-foreground" />
						{:else if selected}
							<Check class="size-4 shrink-0 text-(--action-primary)" />
						{/if}
					</InsetListRow>
				{/each}
			{:else}
				<InsetListRow as="div" bodyClass="gap-3">
					<span class="flex flex-1 flex-col gap-0.5 py-3">
						<span>{REMOTE_CONTROL_TEXT.LAN_ONLY_LABEL}</span>

						<span class="text-caption text-muted-foreground">
							{lanSummary
								? `${REMOTE_CONTROL_TEXT.LAN_ONLY_DESCRIPTION} (${lanSummary})`
								: REMOTE_CONTROL_TEXT.LAN_ONLY_DESCRIPTION}
						</span>
					</span>

					<Check class="size-4 shrink-0 text-(--action-primary)" />
				</InsetListRow>
			{/if}
		{/if}
	</InsetList>

	{#if locked}
		<p class="text-caption text-muted-foreground">
			{REMOTE_CONTROL_TEXT.SHARED_SERVICE_HINT}
		</p>
	{/if}
{/if}
