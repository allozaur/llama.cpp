<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Smartphone } from '@lucide/svelte';
	import { RemoteClientPanel, ServerPairingPanel } from '#lib/components/app/index.ts';
	import { MS_PER_SECOND, REMOTE_CONTROL_TEXT as TEXT } from '#lib/constants/index.ts';
	import { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { deviceName, remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { formatRelativeTime } from '#lib/utils/index.ts';
	import { onMount } from 'svelte';

	interface Props {
		/** Called after a remote client disconnects from its host, e.g. to close settings. */
		onDisconnect?: () => void;
	}

	let { onDisconnect }: Props = $props();

	const pairing = useAgentPairingLink();

	onMount(() => {
		if (!agentServers.homeIsRemote) void remoteControl.loadDevices();
	});
</script>

{#if agentServers.homeIsRemote}
	<RemoteClientPanel {onDisconnect} />
{:else}
	<div class="flex flex-col gap-6">
		<div class="flex flex-col gap-3">
			<h3 class="inset-list-title px-0!">{TEXT.PAIR_TITLE}</h3>

			<p class="text-caption text-muted-foreground">{TEXT.WORKSPACE_HINT}</p>

			<ServerPairingPanel
				autoGenerate
				computer={TEXT.THIS_COMPUTER}
				hint={TEXT.PAIR_HINT}
				{pairing}
				showCode
			/>
		</div>

		<div class="flex flex-col gap-3">
			<h3 class="inset-list-title px-0!">{TEXT.DEVICES_TITLE}</h3>

			<InsetList>
				{#each remoteControl.devices as device (device.id)}
					<InsetListRow as="div" bodyClass="gap-3" icon={Smartphone}>
						<span class="flex min-w-0 flex-1 flex-col gap-0.5 py-3">
							<span class="truncate" title={device.user_agent}>{deviceName(device.user_agent)}</span
							>

							<span class="text-caption text-muted-foreground">
								{TEXT.PAIRED}
								{formatRelativeTime(device.created_at * MS_PER_SECOND)}{device.last_seen
									? `, ${TEXT.LAST_SEEN} ${formatRelativeTime(device.last_seen * MS_PER_SECOND)}`
									: ''}
							</span>
						</span>

						{#if device.current}
							<span class="shrink-0 text-caption text-muted-foreground">{TEXT.THIS_DEVICE}</span>
						{:else}
							<Button
								aria-label={`${TEXT.REMOVE} ${deviceName(device.user_agent)}`}
								onclick={() => void remoteControl.removeDevice(device.id)}
								size="sm"
								variant="ghost">{TEXT.REMOVE}</Button
							>
						{/if}
					</InsetListRow>
				{:else}
					<InsetListRow as="div">
						<span class="py-3 text-muted-foreground">{TEXT.DEVICES_EMPTY}</span>
					</InsetListRow>
				{/each}
			</InsetList>
		</div>
	</div>
{/if}
