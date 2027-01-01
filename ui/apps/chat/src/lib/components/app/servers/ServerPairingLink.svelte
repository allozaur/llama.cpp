<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Select from '@ggml-org/llama-ui/ui/select';
	import { Copy, RefreshCw } from '@lucide/svelte';
	import { AGENT_PAIRING_TEXT, ICON_CLASS_DEFAULT } from '#lib/constants/index.ts';
	import type { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { hostLabel, remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { copyToClipboard } from '#lib/utils/index.ts';

	interface Props {
		pairing: ReturnType<typeof useAgentPairingLink>;
		/** Asks for a new code; no refresh button without it. */
		onRefresh?: () => void;
		/** Shows the code in a copyable box, for when scanning is not possible. */
		showCode?: boolean;
		/** Phone shows the QR code; computer focuses on the copyable pairing link and code. */
		target?: 'phone' | 'computer';
	}

	let { onRefresh, pairing, showCode = false, target = 'phone' }: Props = $props();

	const id = $props.id();

	function addressLabel(url: string): string {
		const { host, protocol } = new URL(url);

		// a full URL keeps its hostname for the label
		return hostLabel(protocol === 'https:' ? url : host);
	}
</script>

<div class="flex flex-col items-start gap-3">
	{#if pairing.urls.length > 1}
		<!-- the other device must be on the network picked here -->
		<div class="flex w-full flex-col gap-1.5">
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

	{#if target === 'phone' && pairing.qr}
		<img
			alt={AGENT_PAIRING_TEXT.QR_ALT}
			class={['rounded-md transition-opacity duration-150', pairing.busy && 'opacity-60']}
			src={pairing.qr}
		/>
	{/if}

	{#if target === 'computer' && pairing.link}
		<div class="flex w-full flex-col gap-1">
			<span class="text-caption text-muted-foreground">{AGENT_PAIRING_TEXT.LINK_LABEL}</span>

			<div
				class={[
					'flex w-full items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1.5 transition-opacity duration-150',
					pairing.busy && 'opacity-60'
				]}
			>
				<code class="min-w-0 flex-1 break-all font-mono text-caption select-all">
					{pairing.link}
				</code>

				<Button
					aria-label={AGENT_PAIRING_TEXT.COPY_LINK}
					class="size-7 shrink-0"
					onclick={() =>
						void copyToClipboard(
							pairing.link,
							AGENT_PAIRING_TEXT.COPIED,
							AGENT_PAIRING_TEXT.COPY_FAILED
						)}
					size="icon"
					title={AGENT_PAIRING_TEXT.COPY_LINK}
					variant="ghost"
				>
					<Copy class={ICON_CLASS_DEFAULT} />
				</Button>
			</div>
		</div>
	{/if}

	{#if showCode}
		<div class="flex w-full flex-col gap-1">
			{#if target === 'computer'}
				<span class="text-caption text-muted-foreground">{AGENT_PAIRING_TEXT.CODE_LABEL}</span>
			{/if}

			<div
				class={[
					'flex w-full items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1.5 transition-opacity duration-150',
					pairing.busy && 'opacity-60'
				]}
			>
				<code class="min-w-0 flex-1 break-all font-mono text-caption select-all">
					{pairing.code}
				</code>

				<Button
					aria-label={AGENT_PAIRING_TEXT.COPY_CODE}
					class="size-7 shrink-0"
					onclick={() =>
						void copyToClipboard(
							pairing.code,
							AGENT_PAIRING_TEXT.CODE_COPIED,
							AGENT_PAIRING_TEXT.COPY_FAILED
						)}
					size="icon"
					title={AGENT_PAIRING_TEXT.COPY_CODE}
					variant="ghost"
				>
					<Copy class={ICON_CLASS_DEFAULT} />
				</Button>
			</div>
		</div>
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
				<RefreshCw class={[ICON_CLASS_DEFAULT, pairing.busy && 'animate-spin']} />

				{AGENT_PAIRING_TEXT.NEW_CODE}
			</Button>
		{/if}
	</div>
</div>
