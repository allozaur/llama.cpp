<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as ToggleGroup from '@ggml-org/llama-ui/ui/toggle-group';
	import { Laptop, LoaderCircle, Smartphone } from '@lucide/svelte';
	import RemoteLinkVisual from '#lib/components/app/servers/RemoteLinkVisual.svelte';
	import RemoteReachPicker from '#lib/components/app/servers/RemoteReachPicker.svelte';
	import ServerPairingLink from '#lib/components/app/servers/ServerPairingLink.svelte';
	import {
		AGENT_PAIRING_TEXT,
		ICON_CLASS_DEFAULT,
		PHONE_LINK_TEXT,
		REMOTE_CONTROL_TEXT as TEXT
	} from '#lib/constants/index.ts';
	import { RemoteReach } from '#lib/enums/index.ts';
	import type { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { useRemoteLink } from '#lib/hooks/use-remote-link.svelte.ts';
	import { deviceName, remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { untrack } from 'svelte';

	interface Props {
		/** Automatically mints a pairing code once exposed without needing a button click. */
		autoGenerate?: boolean;
		/** Narrow reach picker for the side panel. */
		compact?: boolean;
		computer: string;
		/** Text over the QR code on the Phone tab. */
		hint: string;
		/** Fallback label for the button if auto-generation is off or failed. */
		pairLabel?: string;
		pairing: ReturnType<typeof useAgentPairingLink>;
		showCode?: boolean;
	}

	let {
		autoGenerate = false,
		compact = false,
		computer,
		hint,
		pairLabel = TEXT.PAIR,
		pairing,
		showCode = false
	}: Props = $props();

	let target = $state<'phone' | 'computer'>('phone');

	const link = useRemoteLink(() => pairing.code);
	const linkedName = $derived(link.linked ? deviceName(link.linked.user_agent) : undefined);
	/** Hide pairing actions while the Agent app is explicitly set to Local only. */
	const isLocalOnlyApp = $derived(
		remoteControl.hasAppBridge &&
			(remoteControl.changing ?? remoteControl.reach?.reach) === RemoteReach.LOCAL
	);
	const activeHint = $derived(target === 'computer' ? PHONE_LINK_TEXT.COMPUTER_HINT : hint);
	const deviceKind = $derived(target === 'computer' ? 'desktop' : 'mobile');

	let autoTried = false;

	$effect(() => {
		if (!autoGenerate || isLocalOnlyApp) {
			autoTried = false;

			return;
		}

		// wait until the Agent app reports initial reach so we don't mint a code when Local only
		if (remoteControl.hasAppBridge && !remoteControl.reach) return;
		if (autoTried || pairing.code || pairing.expired || pairing.busy) return;

		autoTried = true;
		untrack(() => void pairing.generate());
	});

	/** Replaces the code in place without clearing the current QR/code first, avoiding layout jumps. */
	function refreshCode() {
		if (!pairing.busy) void pairing.generate();
	}

	function handleReachChange(next: RemoteReach) {
		if (next === RemoteReach.LOCAL) pairing.reset();
		else if (pairing.code) refreshCode();
	}
</script>

<div class="flex flex-col gap-3">
	<RemoteReachPicker {compact} onChange={handleReachChange} />

	{#if !isLocalOnlyApp}
		{#if pairing.code}
			<ToggleGroup.Root
				aria-label={PHONE_LINK_TEXT.TARGET_LABEL}
				class="grid w-full grid-cols-2"
				onValueChange={(value) => {
					if (value === 'phone' || value === 'computer') target = value;
				}}
				type="single"
				value={target}
			>
				<ToggleGroup.Item class="gap-1.5 px-2 text-caption" value="phone">
					<Smartphone class="size-3.5 shrink-0" />

					<span class="truncate">{PHONE_LINK_TEXT.PHONE_TAB}</span>
				</ToggleGroup.Item>

				<ToggleGroup.Item class="gap-1.5 px-2 text-caption" value="computer">
					<Laptop class="size-3.5 shrink-0" />

					<span class="truncate">{PHONE_LINK_TEXT.COMPUTER_TAB}</span>
				</ToggleGroup.Item>
			</ToggleGroup.Root>

			{#if !pairing.isLocalOnly}
				<RemoteLinkVisual {computer} device={linkedName} {deviceKind} />
			{/if}

			{#if pairing.isLocalOnly}
				<ServerPairingLink onRefresh={refreshCode} {pairing} {showCode} {target} />
			{:else if link.linked}
				<Button
					class="self-start"
					disabled={pairing.busy}
					onclick={refreshCode}
					size="sm"
					variant="outline"
				>
					{TEXT.PAIR_ANOTHER}
				</Button>
			{:else}
				<p class="text-caption text-muted-foreground">{activeHint}</p>

				<ServerPairingLink onRefresh={refreshCode} {pairing} {showCode} {target} />
			{/if}
		{:else if pairing.expired}
			<p class="text-caption text-muted-foreground">{AGENT_PAIRING_TEXT.EXPIRED}</p>

			<Button
				class="self-start"
				disabled={pairing.busy}
				onclick={refreshCode}
				size="sm"
				variant="outline">{AGENT_PAIRING_TEXT.NEW_CODE}</Button
			>
		{:else}
			<Button
				class="self-start"
				disabled={pairing.busy}
				onclick={refreshCode}
				size="sm"
				variant="outline"
			>
				{#if pairing.busy}
					<LoaderCircle class={[ICON_CLASS_DEFAULT, 'animate-spin']} />
				{:else if compact}
					<Smartphone class={ICON_CLASS_DEFAULT} />
				{/if}

				{pairLabel}
			</Button>
		{/if}
	{/if}
</div>
