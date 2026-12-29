<script lang="ts">
	import { Check, Laptop, Smartphone, WifiOff } from '@lucide/svelte';
	import {
		AGENT_SERVER_ICON,
		REMOTE_CLIENT_TEXT,
		REMOTE_CONTROL_TEXT
	} from '#lib/constants/index.ts';

	interface Props {
		/** Host computer's name, or the address the link is for. */
		computer: string;
		/** The client is this device when the host is external. */
		hostIsExternal?: boolean;
		/** Client device label; undefined while waiting for a device to pair. */
		device?: string;
		/** Icon for the client device side. */
		deviceKind?: 'mobile' | 'desktop';
		/** Link state; defaults to connected when `device` is set, otherwise waiting. */
		status?: 'waiting' | 'connected' | 'offline';
	}

	let { computer, device, deviceKind = 'mobile', hostIsExternal = false, status }: Props = $props();

	const resolvedStatus = $derived(status ?? (device ? 'connected' : 'waiting'));
	const linked = $derived(resolvedStatus === 'connected');
	const offline = $derived(resolvedStatus === 'offline');
	const DeviceIcon = $derived(deviceKind === 'desktop' ? Laptop : Smartphone);
	const LocalIcon = $derived(hostIsExternal ? DeviceIcon : Laptop);
	const PeerIcon = $derived(hostIsExternal ? AGENT_SERVER_ICON : DeviceIcon);
	const localName = $derived(
		hostIsExternal ? (device ?? REMOTE_CONTROL_TEXT.THIS_DEVICE) : computer
	);
	const peerName = $derived(hostIsExternal ? computer : device);
	const statusLabel = $derived(
		linked
			? `${REMOTE_CONTROL_TEXT.LINKED}: ${peerName ?? REMOTE_CONTROL_TEXT.THIS_DEVICE}`
			: offline
				? REMOTE_CLIENT_TEXT.OFFLINE_FROM(computer)
				: REMOTE_CONTROL_TEXT.WAITING
	);
	const DOTS = [0, 1, 2];
</script>

<div aria-label={statusLabel} class="flex items-center gap-2 py-1" role="status">
	<div class={['flex shrink-0 flex-col items-center gap-1', hostIsExternal ? 'w-20' : 'w-16']}>
		<span class="grid size-9 place-items-center rounded-full bg-muted text-foreground">
			<LocalIcon class="size-4" />
		</span>

		<span class="w-full truncate text-center text-caption text-muted-foreground" title={localName}>
			{localName}
		</span>
	</div>

	<div class="relative -mt-5 h-0.5 min-w-8 flex-1 overflow-hidden rounded-full">
		<span class="link-dashes absolute inset-0 text-border"></span>

		{#if linked}
			<span class="link-fill absolute inset-0 rounded-full bg-(--action-primary)"></span>
		{:else if !offline}
			{#each DOTS as dot (dot)}
				<!-- one dot width shorter than the line, so the dot stops at the end -->
				<span
					style:animation-delay="{dot * 0.4}s"
					class="link-dot absolute inset-y-0 left-0 w-[calc(100%-0.375rem)]"
				>
					<span
						class="absolute top-1/2 left-0 size-1.5 -translate-y-1/2 rounded-full bg-(--action-primary)"
					></span>
				</span>
			{/each}
		{/if}
	</div>

	<div class={['flex shrink-0 flex-col items-center gap-1', hostIsExternal ? 'w-20' : 'w-16']}>
		<span
			class={[
				'relative grid size-9 place-items-center rounded-full transition-colors duration-300',
				linked
					? 'bg-(--action-primary) text-(--fg-on-action)'
					: offline
						? 'bg-muted text-muted-foreground'
						: 'device-waiting bg-muted text-muted-foreground'
			]}
		>
			<PeerIcon class="size-4" />

			{#if linked}
				<span
					class="check-pop absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-background text-(--action-primary) ring-2 ring-background"
				>
					<Check class="size-3" strokeWidth={3} />
				</span>
			{:else if offline}
				<span
					class="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-background text-muted-foreground ring-2 ring-background"
				>
					<WifiOff class="size-2.5" strokeWidth={2.5} />
				</span>
			{/if}
		</span>

		<span
			class={[
				'w-full truncate text-center text-caption',
				linked ? 'text-foreground' : 'text-muted-foreground'
			]}
			title={peerName}
		>
			{peerName ?? (offline ? REMOTE_CLIENT_TEXT.OFFLINE : REMOTE_CONTROL_TEXT.WAITING)}
		</span>
	</div>
</div>

<style>
	.link-dot {
		display: none;
	}

	.link-dashes {
		background-image: linear-gradient(to right, currentColor 50%, transparent 50%);
		background-size: 6px 100%;
	}

	@media (prefers-reduced-motion: no-preference) {
		.link-dot {
			animation: link-run 1.2s ease-in-out infinite;
			display: block;
			opacity: 0;
		}

		.link-fill {
			animation: link-fill 0.45s cubic-bezier(0.2, 0, 0, 1) both;
			transform-origin: left;
		}

		.device-waiting {
			animation: device-wait 1.6s ease-in-out infinite;
		}

		.check-pop {
			animation: check-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) 0.35s both;
		}
	}

	@keyframes link-run {
		0% {
			opacity: 0;
			transform: translateX(0);
		}
		20%,
		80% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translateX(100%);
		}
	}

	@keyframes link-fill {
		from {
			transform: scaleX(0);
		}
		to {
			transform: scaleX(1);
		}
	}

	@keyframes device-wait {
		0%,
		100% {
			box-shadow: 0 0 0 0 color-mix(in oklab, var(--action-primary) 30%, transparent);
		}
		50% {
			box-shadow: 0 0 0 6px color-mix(in oklab, var(--action-primary) 0%, transparent);
		}
	}

	@keyframes check-pop {
		from {
			transform: scale(0);
		}
		to {
			transform: scale(1);
		}
	}
</style>
