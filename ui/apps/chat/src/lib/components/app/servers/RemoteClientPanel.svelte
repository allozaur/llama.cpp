<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Laptop, Network, RefreshCw, Smartphone, Unplug } from '@lucide/svelte';
	import { DialogConfirmation } from '#lib/components/app/dialogs/index.ts';
	import RemoteLinkVisual from '#lib/components/app/servers/RemoteLinkVisual.svelte';
	import {
		ICON_CLASS_DEFAULT,
		MS_PER_SECOND,
		REMOTE_CLIENT_TEXT as CLIENT,
		REMOTE_CONTROL_TEXT as TEXT
	} from '#lib/constants/index.ts';
	import { useEnvironments } from '#lib/hooks/use-environments.svelte.ts';
	import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { deviceStore } from '#lib/stores/device.svelte.ts';
	import { deviceName, hostLabel, remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { formatRelativeTime } from '#lib/utils/index.ts';
	import { onMount } from 'svelte';

	interface Props {
		/** Compact layout for the side panel and mobile Environment drawer. */
		compact?: boolean;
		/** Called after this device disconnects from its host, e.g. to close settings. */
		onDisconnect?: () => void;
	}

	let { compact = false, onDisconnect }: Props = $props();

	const environments = useEnvironments();

	let confirmingDisconnect = $state(false);
	let reconnecting = $state(false);

	onMount(() => {
		if (serverSessions.connected) void remoteControl.loadDevices();
	});

	const hostName = $derived(agentServers.activeHostName);
	const hostAddress = $derived(agentServers.activeHostAddress);
	const networkAddress = $derived(hostAddress ? hostLabel(hostAddress) : '');
	const connected = $derived(serverSessions.connected);
	const currentDevice = $derived(remoteControl.currentDevice);
	const thisDeviceName = $derived(
		deviceName(
			currentDevice?.user_agent || (typeof navigator !== 'undefined' ? navigator.userAgent : '')
		)
	);
	const pairedRelative = $derived(
		currentDevice?.created_at
			? `${TEXT.PAIRED} ${formatRelativeTime(currentDevice.created_at * MS_PER_SECOND)}`
			: ''
	);
	const deviceKind = $derived(
		deviceStore.isMobile || deviceStore.isIOSDevice || deviceStore.isTouch ? 'mobile' : 'desktop'
	);
	const DeviceIcon = $derived(deviceKind === 'desktop' ? Laptop : Smartphone);

	async function reconnect() {
		if (reconnecting) return;

		reconnecting = true;
		try {
			await serverSessions.client.connect();

			if (serverSessions.connected) void remoteControl.loadDevices();
		} catch {
			// ServerAgent schedules background retries on failure
		} finally {
			reconnecting = false;
		}
	}

	async function confirmDisconnect() {
		confirmingDisconnect = false;

		const active = agentServers.active;

		if (active) {
			await environments.remove(active.base);
			onDisconnect?.();

			return;
		}

		if (await remoteControl.disconnectCurrentDevice()) {
			serverSessions.client.close();
			await agentPairing.check().catch(() => {});
			onDisconnect?.();
		}
	}
</script>

{#if compact}
	<div class="flex flex-col gap-3">
		<RemoteLinkVisual
			computer={hostName}
			device={TEXT.THIS_DEVICE}
			{deviceKind}
			status={connected ? 'connected' : 'offline'}
		/>

		<div class="flex flex-col gap-1 text-caption text-muted-foreground">
			<div class="flex items-center gap-1.5">
				<span
					class={[
						'size-1.5 shrink-0 rounded-full',
						connected ? 'bg-fill-success' : 'bg-muted-foreground/50'
					]}
				></span>

				<span class="truncate text-foreground">
					{connected ? CLIENT.CONNECTED : reconnecting ? CLIENT.RECONNECTING : CLIENT.OFFLINE}
				</span>
			</div>

			{#if networkAddress}
				<p class="truncate" title={hostAddress}>{networkAddress}</p>
			{/if}

			{#if pairedRelative}
				<p class="truncate">{pairedRelative}</p>
			{/if}
		</div>

		<p class="text-caption text-muted-foreground">{CLIENT.HOST_MANAGED_HINT(hostName)}</p>

		<div class="flex flex-wrap gap-2">
			{#if !connected}
				<Button disabled={reconnecting} onclick={() => void reconnect()} size="sm" variant="outline">
					<RefreshCw class={[ICON_CLASS_DEFAULT, reconnecting && 'animate-spin']} />

					{reconnecting ? CLIENT.RECONNECTING : CLIENT.RECONNECT}
				</Button>
			{/if}

			<Button
				class="text-destructive hover:text-destructive"
				disabled={remoteControl.disconnecting}
				onclick={() => (confirmingDisconnect = true)}
				size="sm"
				variant="ghost"
			>
				<Unplug class={ICON_CLASS_DEFAULT} />

				{CLIENT.DISCONNECT}
			</Button>
		</div>
	</div>
{:else}
	<div class="flex flex-col gap-6">
		<RemoteLinkVisual
			computer={hostName}
			device={thisDeviceName}
			{deviceKind}
			status={connected ? 'connected' : 'offline'}
		/>

		<InsetList caption={CLIENT.HOST_MANAGED_HINT(hostName)} title={CLIENT.TITLE}>
			<InsetListRow as="div" bodyClass="gap-3" icon={Laptop}>
				<span class="flex min-w-0 flex-1 flex-col gap-0.5 py-3">
					<span class="truncate">{hostName}</span>

					<span class="text-caption text-muted-foreground">{CLIENT.HOST}</span>
				</span>

				<span class="flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
					<span
						class={[
							'size-2 shrink-0 rounded-full',
							connected ? 'bg-fill-success' : 'bg-muted-foreground/50'
						]}
					></span>

					<span>
						{connected ? CLIENT.CONNECTED : reconnecting ? CLIENT.RECONNECTING : CLIENT.OFFLINE}
					</span>
				</span>
			</InsetListRow>

			{#if networkAddress}
				<InsetListRow as="div" bodyClass="gap-3" icon={Network}>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5 py-3">
						<span class="truncate" title={hostAddress}>{networkAddress}</span>

						<span class="text-caption text-muted-foreground">{CLIENT.ADDRESS}</span>
					</span>
				</InsetListRow>
			{/if}

			<InsetListRow as="div" bodyClass="gap-3" icon={DeviceIcon}>
				<span class="flex min-w-0 flex-1 flex-col gap-0.5 py-3">
					<span class="truncate">{thisDeviceName}</span>

					<span class="text-caption text-muted-foreground">
						{pairedRelative ? `${TEXT.THIS_DEVICE} · ${pairedRelative}` : TEXT.THIS_DEVICE}
					</span>
				</span>
			</InsetListRow>
		</InsetList>

		<InsetList>
			{#if !connected}
				<InsetListRow
					disabled={reconnecting}
					icon={RefreshCw}
					onclick={() => void reconnect()}
				>
					{reconnecting ? CLIENT.RECONNECTING : CLIENT.RECONNECT}
				</InsetListRow>
			{/if}

			<InsetListRow
				bodyClass="text-destructive"
				disabled={remoteControl.disconnecting}
				icon={Unplug}
				iconClass="text-destructive"
				onclick={() => (confirmingDisconnect = true)}
			>
				{CLIENT.DISCONNECT}
			</InsetListRow>
		</InsetList>
	</div>
{/if}

<DialogConfirmation
	confirmText={CLIENT.DISCONNECT_CONFIRM}
	description={CLIENT.DISCONNECT_DESCRIPTION(hostName)}
	onCancel={() => (confirmingDisconnect = false)}
	onConfirm={() => void confirmDisconnect()}
	open={confirmingDisconnect}
	title={CLIENT.DISCONNECT_TITLE}
	variant="destructive"
/>
