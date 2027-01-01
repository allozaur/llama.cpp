<script lang="ts">
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { ChevronDown, Radio } from '@lucide/svelte';
	import { RemoteClientPanel, ServerPairingPanel } from '#lib/components/app/index.ts';
	import {
		CHAT_SIDE_PANEL_ROW_ACTION_CLASS,
		CHAT_SIDE_PANEL_ROW_CLASS,
		CHAT_SIDE_PANEL_SECTION_CLASS,
		CHAT_SIDE_PANEL_SECTION_OPEN_CLASS,
		PHONE_LINK_TEXT as TEXT,
		REMOTE_CONTROL_TEXT,
		SWITCH_SIZE
	} from '#lib/constants/index.ts';
	import { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { RouterService } from '#lib/services/router.service.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { conversationsStore, deviceStore } from '#lib/stores/index.ts';
	import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	const remote = $derived(agentServers.homeIsRemote);
	const computer = $derived(
		remote ? agentServers.homeLabel : agentServers.homeName || REMOTE_CONTROL_TEXT.THIS_COMPUTER
	);
	const session = $derived(conversationsStore.activeConversation);
	const id = $derived(session?.id);
	const environment = $derived(session?.environment ?? agentServers.active?.base ?? '');
	const pairing = useAgentPairingLink(() => (id ? RouterService.chat(id) : undefined));
	let open = $state(false);
	let enabled = $state<boolean | null>(null);
	let saving = $state(false);
	let unavailable = $state(false);
	let generation = 0;

	$effect.pre(() => {
		const current = id;
		const base = environment;
		const request = ++generation;

		enabled = null;
		saving = false;
		unavailable = false;

		if (!current || remote) return;

		void remoteControl
			.sessionAccess(base, current)
			.then((value) => {
				if (request === generation) enabled = value;
			})
			.catch(() => {
				if (request === generation) unavailable = true;
			});
	});

	$effect(() => {
		if (!open || !enabled) untrack(pairing.reset);
		else if (!remote) untrack(() => void remoteControl.loadReach());
	});

	async function toggleAccess(next: boolean) {
		if (!id || remote || saving || unavailable) return;

		// A user change takes priority over an initial read still in flight.
		const request = ++generation;

		saving = true;
		try {
			const value = await remoteControl.sessionAccess(environment, id, next);

			if (request === generation) enabled = value;
		} catch {
			if (request !== generation) return;

			if (enabled === null) unavailable = true;

			toast.error(TEXT.FAILED);
		} finally {
			if (request === generation) saving = false;
		}
	}
</script>

{#if id && (remote || !deviceStore.isMobile)}
	<li class={[CHAT_SIDE_PANEL_SECTION_CLASS, open && CHAT_SIDE_PANEL_SECTION_OPEN_CLASS]}>
		<Collapsible.Root bind:open>
			<div class={[CHAT_SIDE_PANEL_ROW_CLASS, CHAT_SIDE_PANEL_ROW_ACTION_CLASS, 'relative']}>
				<Collapsible.Trigger
					class="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 after:absolute after:inset-0"
				>
					<Radio class="size-icon-md shrink-0 text-muted-foreground" />

					<span class="truncate">{TEXT.SECTION_LABEL}</span>
				</Collapsible.Trigger>

				<span class="relative flex shrink-0">
					<Switch
						bind:checked={
							() => remote || (enabled ?? !unavailable), (next) => void toggleAccess(next)
						}
						aria-label={TEXT.SECTION_LABEL}
						disabled={remote || unavailable || saving}
						size={SWITCH_SIZE.DENSE}
					/>
				</span>

				<ChevronDown
					class={[
						'pointer-events-none size-icon-sm shrink-0 text-muted-foreground transition-[rotate]',
						!open && '-rotate-90'
					]}
				/>
			</div>

			<Collapsible.Content>
				<div class="flex flex-col gap-3 px-2 pt-1 pb-3">
					{#if remote}
						<RemoteClientPanel compact />

						<p class="text-caption text-muted-foreground">
							{REMOTE_CONTROL_TEXT.MANAGED(computer)}
						</p>
					{:else if unavailable}
						<p class="text-caption text-muted-foreground" role="status">{TEXT.UNAVAILABLE}</p>
					{:else if enabled === false}
						<p class="text-caption text-muted-foreground">{TEXT.PRIVATE}</p>
					{:else if enabled && remoteControl.hasAppBridge && !remoteControl.isExposed}
						<p class="text-caption text-muted-foreground">{TEXT.NETWORK_OFF}</p>
					{:else if enabled}
						<p class="text-caption break-words text-muted-foreground">
							{TEXT.DESCRIPTION(computer)}
						</p>

						<p class="text-caption text-muted-foreground">{REMOTE_CONTROL_TEXT.WORKSPACE_HINT}</p>

						<ServerPairingPanel
							autoGenerate={open}
							compact
							{computer}
							hint={TEXT.HINT}
							{pairing}
							showCode
						/>
					{/if}
				</div>
			</Collapsible.Content>
		</Collapsible.Root>
	</li>
{/if}
