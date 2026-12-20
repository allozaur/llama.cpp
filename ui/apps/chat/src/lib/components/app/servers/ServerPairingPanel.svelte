<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import RemoteLinkVisual from '#lib/components/app/servers/RemoteLinkVisual.svelte';
	import RemoteReachPicker from '#lib/components/app/servers/RemoteReachPicker.svelte';
	import ServerPairingLink from '#lib/components/app/servers/ServerPairingLink.svelte';
	import { AGENT_PAIRING_TEXT, REMOTE_CONTROL_TEXT as TEXT } from '#lib/constants/index.ts';
	import type { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { useRemoteLink } from '#lib/hooks/use-remote-link.svelte.ts';
	import { deviceName } from '#lib/stores/remote-control.svelte.ts';

	interface Props {
		/** Narrow reach picker for the side panel. */
		compact?: boolean;
		computer: string;
		/** Text over the QR code: what scanning it does. */
		hint: string;
		pairing: ReturnType<typeof useAgentPairingLink>;
		showCode?: boolean;
	}

	let { compact = false, computer, hint, pairing, showCode = false }: Props = $props();

	const link = useRemoteLink(() => pairing.code);
	const linkedName = $derived(link.linked ? deviceName(link.linked.user_agent) : undefined);

	function pairAgain() {
		pairing.reset();
		void pairing.generate();
	}
</script>

<div class="flex flex-col gap-3">
	<RemoteReachPicker {compact} onChange={() => pairing.code && pairAgain()} />

	{#if pairing.code}
		{#if !pairing.isLocalOnly}
			<RemoteLinkVisual {computer} device={linkedName} />
		{/if}

		{#if pairing.isLocalOnly}
			<ServerPairingLink onRefresh={pairAgain} {pairing} {showCode} />
		{:else if link.linked}
			<Button class="self-start" onclick={pairAgain} size="sm" variant="outline">
				{TEXT.PAIR_ANOTHER}
			</Button>
		{:else}
			<p class="text-caption text-muted-foreground">{hint}</p>

			<ServerPairingLink onRefresh={pairAgain} {pairing} {showCode} />
		{/if}
	{:else if pairing.expired}
		<p class="text-caption text-muted-foreground">{AGENT_PAIRING_TEXT.EXPIRED}</p>

		<Button
			class="self-start"
			disabled={pairing.busy}
			onclick={pairAgain}
			size="sm"
			variant="outline">{AGENT_PAIRING_TEXT.NEW_CODE}</Button
		>
	{:else if !pairing.busy}
		<Button class="self-start" onclick={pairing.generate} size="sm" variant="outline">
			{TEXT.PAIR}
		</Button>
	{/if}
</div>
