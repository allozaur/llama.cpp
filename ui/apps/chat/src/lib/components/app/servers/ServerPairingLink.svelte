<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Select from '@ggml-org/llama-ui/ui/select';
	import { RefreshCw } from '@lucide/svelte';
	import { AGENT_PAIRING_TEXT, ICON_CLASS_DEFAULT } from '#lib/constants/index.ts';
	import type { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { hostLabel, remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { copyToClipboard } from '#lib/utils/index.ts';

	interface Props {
		pairing: ReturnType<typeof useAgentPairingLink>;
		/** Asks for a new code; no refresh button without it. */
		onRefresh?: () => void;
		/** Shows the code under the QR code, for when scanning is not possible. */
		showCode?: boolean;
	}

	let { onRefresh, pairing, showCode = false }: Props = $props();

	const id = $props.id();

	function addressLabel(url: string): string {
		const { host, protocol } = new URL(url);

		// an HTTPS address is the public one, e.g. from tailscale serve
		return hostLabel(protocol === 'https:' ? url : host);
	}
</script>

<div class="flex flex-col items-start gap-3">
	{#if pairing.urls.length > 1}
		<!-- the other device must be on the network picked here -->
		<div class="flex flex-col gap-1.5">
			<label class="text-body-sm text-muted-foreground" for={id}>
				{AGENT_PAIRING_TEXT.ADDRESS_LABEL}
			</label>

			<Select.Root bind:value={pairing.url} type="single">
				<Select.Trigger {id}>{addressLabel(pairing.url)}</Select.Trigger>

				<Select.Content>
					{#each pairing.urls as option (option)}
						<Select.Item label={addressLabel(option)} value={option}
							>{addressLabel(option)}</Select.Item
						>
					{/each}
				</Select.Content>
			</Select.Root>
		</div>
	{:else if pairing.urls.length === 1}
		<p class="text-body-sm text-muted-foreground">{addressLabel(pairing.urls[0])}</p>
	{:else if pairing.isLocalOnly}
		<p class="text-body-sm text-muted-foreground">
			{remoteControl.canChangeReach
				? AGENT_PAIRING_TEXT.LOCAL_ONLY_PICK
				: AGENT_PAIRING_TEXT.LOCAL_ONLY}
		</p>
	{/if}

	{#if pairing.qr}
		<img alt={AGENT_PAIRING_TEXT.QR_ALT} class="rounded-md" src={pairing.qr} />
	{/if}

	{#if showCode}
		<code class="break-all select-all">{pairing.code}</code>
	{/if}

	<div class="flex flex-wrap gap-2">
		{#if pairing.link}
			<Button
				onclick={() =>
					void copyToClipboard(
						pairing.link,
						AGENT_PAIRING_TEXT.COPIED,
						AGENT_PAIRING_TEXT.COPY_FAILED
					)}
				size="sm"
				variant="outline">{AGENT_PAIRING_TEXT.COPY_LINK}</Button
			>
		{/if}

		{#if onRefresh}
			<Button disabled={pairing.busy} onclick={onRefresh} size="sm" variant="ghost">
				<RefreshCw class={ICON_CLASS_DEFAULT} />

				{AGENT_PAIRING_TEXT.NEW_CODE}
			</Button>
		{/if}
	</div>
</div>
