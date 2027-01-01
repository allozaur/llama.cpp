<script lang="ts">
	import * as ToggleGroup from '@ggml-org/llama-ui/ui/toggle-group';
	import { LoaderCircle } from '@lucide/svelte';
	import { REMOTE_CONTROL_TEXT, REMOTE_REACH_OPTIONS } from '#lib/constants/index.ts';
	import { RemoteReach } from '#lib/enums/index.ts';
	import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { onMount } from 'svelte';

	interface Props {
		/** Compact 2-way scope picker for the side panel (toggle lives inline on the Remote Access row). */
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
	const tailscaleOff = $derived(!!remoteControl.reach?.tailscaleOff);
	const isChanging = $derived(!!remoteControl.changing);
	const lanSummary = $derived(remoteControl.reach?.lan.join(', ') ?? '');

	function available(value: RemoteReach) {
		return !locked && (value !== RemoteReach.TAILSCALE || hasTailscale);
	}

	async function pick(value: RemoteReach) {
		if (value === current || !available(value)) return;

		if (await remoteControl.setReach(value)) onChange?.(value);
	}
</script>

{#if !remoteControl.hasAppBridge}
	{#if compact}
		<p class="text-caption text-muted-foreground">{REMOTE_CONTROL_TEXT.BROWSER_HINT}</p>
	{/if}
{:else if compact}
	<div class="flex flex-col gap-1.5">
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

		{#if tailscaleOff && !isChanging}
			<p class="text-caption text-muted-foreground" role="status">
				{REMOTE_CONTROL_TEXT.TAILSCALE_OFF}
			</p>
		{/if}
	</div>
{:else if current}
	<div class="flex flex-col gap-1 rounded-lg bg-muted px-4 py-3" role="status">
		{#if current === RemoteReach.LOCAL}
			<span>{REMOTE_CONTROL_TEXT.ENABLE_DESCRIPTION_OFF}</span>

			<span class="text-caption text-muted-foreground">{REMOTE_CONTROL_TEXT.NETWORK_SETUP}</span>
		{:else}
			{#if current === RemoteReach.NETWORK}
				<div class="flex flex-wrap justify-between gap-x-3">
					<span>{REMOTE_CONTROL_TEXT.LOCAL_NETWORK}</span>

					<span class="text-muted-foreground">{lanSummary}</span>
				</div>
			{/if}

			{#if hasTailscale || current === RemoteReach.TAILSCALE}
				<div class="flex flex-wrap justify-between gap-x-3">
					<span>{REMOTE_CONTROL_TEXT.TAILSCALE}</span>

					<span class="text-muted-foreground"
						>{remoteControl.reach?.tailscale ?? REMOTE_CONTROL_TEXT.OFF}</span
					>
				</div>
			{/if}
		{/if}
	</div>
{/if}
