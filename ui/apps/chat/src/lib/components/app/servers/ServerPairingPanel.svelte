<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { LoaderCircle, Smartphone } from '@lucide/svelte';
	import RemoteLinkVisual from '#lib/components/app/servers/RemoteLinkVisual.svelte';
	import RemoteReachPicker from '#lib/components/app/servers/RemoteReachPicker.svelte';
	import ServerPairingLink from '#lib/components/app/servers/ServerPairingLink.svelte';
	import {
		AGENT_PAIRING_TEXT,
		ICON_CLASS_DEFAULT,
		REMOTE_CONTROL_TEXT as TEXT
	} from '#lib/constants/index.ts';
	import { RemoteReach } from '#lib/enums/index.ts';
	import type { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { useRemoteLink } from '#lib/hooks/use-remote-link.svelte.ts';
	import { deviceName, remoteControl } from '#lib/stores/remote-control.svelte.ts';

	interface Props {
		/** Narrow reach picker for the side panel. */
		compact?: boolean;
		computer: string;
		/** Text over the QR code: what scanning it does. */
		hint: string;
		/** Label for the button that starts pairing before a code is issued. */
		pairLabel?: string;
		pairing: ReturnType<typeof useAgentPairingLink>;
		showCode?: boolean;
	}

	let {
		compact = false,
		computer,
		hint,
		pairLabel = TEXT.PAIR,
		pairing,
		showCode = false
	}: Props = $props();

	const link = useRemoteLink(() => pairing.code);
	const linkedName = $derived(link.linked ? deviceName(link.linked.user_agent) : undefined);
	/** Hide pairing actions while the Agent app is explicitly set to Local only. */
	const isLocalOnlyApp = $derived(
		remoteControl.hasAppBridge &&
			(remoteControl.changing ?? remoteControl.reach?.reach) === RemoteReach.LOCAL
	);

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
			{#if !pairing.isLocalOnly}
				<RemoteLinkVisual {computer} device={linkedName} />
			{/if}

			{#if pairing.isLocalOnly}
				<ServerPairingLink onRefresh={refreshCode} {pairing} {showCode} />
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
				<p class="text-caption text-muted-foreground">{hint}</p>

				<ServerPairingLink onRefresh={refreshCode} {pairing} {showCode} />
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
