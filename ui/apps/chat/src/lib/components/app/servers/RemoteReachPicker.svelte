<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import * as ToggleGroup from '@ggml-org/llama-ui/ui/toggle-group';
	import { Check, LoaderCircle } from '@lucide/svelte';
	import { REMOTE_CONTROL_TEXT, REMOTE_REACH_OPTIONS } from '#lib/constants/index.ts';
	import { RemoteReach } from '#lib/enums/index.ts';
	import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { onMount } from 'svelte';

	interface Props {
		/** Three small buttons in a row instead of a list, for the side panel. */
		compact?: boolean;
		/** The server restarted on other addresses, so an earlier pairing code is gone. */
		onChange?: () => void;
	}

	let { compact = false, onChange }: Props = $props();

	onMount(() => void remoteControl.loadReach());

	const current = $derived(remoteControl.changing ?? remoteControl.reach?.reach);
	const locked = $derived(remoteControl.reach?.canChange === false);

	function available(value: RemoteReach) {
		return !locked && (value !== RemoteReach.TAILSCALE || !!remoteControl.reach?.tailscale);
	}

	async function pick(value: RemoteReach) {
		if (value === current || !available(value)) return;

		if (await remoteControl.setReach(value)) onChange?.();
	}
</script>

{#if !remoteControl.hasAppBridge}
	<p class="text-caption text-muted-foreground">{REMOTE_CONTROL_TEXT.BROWSER_HINT}</p>
{:else if compact}
	<div class="flex flex-col gap-1.5">
		<ToggleGroup.Root
			aria-label={REMOTE_CONTROL_TEXT.REACH_TITLE}
			class="grid w-full grid-cols-3"
			disabled={locked || !!remoteControl.changing}
			onValueChange={(value) => value && void pick(value as RemoteReach)}
			type="single"
			value={current}
		>
			{#each REMOTE_REACH_OPTIONS as option (option.value)}
				<ToggleGroup.Item
					class="gap-1 px-1.5 text-caption"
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

		{#if remoteControl.changing}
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
		{#each REMOTE_REACH_OPTIONS as option (option.value)}
			{@const selected = current === option.value}

			<InsetListRow
				aria-pressed={selected}
				bodyClass="gap-3"
				disabled={!available(option.value) || !!remoteControl.changing}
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
	</InsetList>

	{#if locked}
		<p class="text-caption text-muted-foreground">
			{REMOTE_CONTROL_TEXT.SHARED_SERVICE_HINT}
		</p>
	{/if}
{/if}
