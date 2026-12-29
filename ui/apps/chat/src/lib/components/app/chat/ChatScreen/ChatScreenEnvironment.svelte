<script lang="ts">
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import {
		Check,
		ChevronDown,
		Folder,
		GitBranch,
		GitCommitHorizontal,
		Laptop,
		LoaderCircle,
		Plus,
		Radio,
		Wrench,
		X
	} from '@lucide/svelte';
	import { ChatFormCurrentWorkingDirectory } from '#lib/components/app/chat/index.ts';
	import { RemoteClientPanel, ServerPairingPanel } from '#lib/components/app/index.ts';
	import {
		AGENT_MODE_TITLE,
		AGENT_SERVER_ICON,
		AGENT_SERVER_TEXT,
		CHAT_SIDE_PANEL_ROW_ACTION_CLASS,
		CHAT_SIDE_PANEL_ROW_CLASS,
		CHAT_SIDE_PANEL_ROWS_CLASS,
		CHAT_SIDE_PANEL_SECTION_CLASS,
		CHAT_SIDE_PANEL_SECTION_GAP_CLASS,
		CHAT_SIDE_PANEL_SECTION_OPEN_CLASS,
		ENVIRONMENT_OFFLINE_DELAY_MS,
		ENVIRONMENT_OFFLINE_LABEL,
		ENVIRONMENT_TOOLS_LABEL,
		ENVIRONMENT_WORKTREE_LABEL,
		ENVIRONMENT_WORKTREE_TOOLTIP,
		PHONE_LINK_TEXT,
		REMOTE_CLIENT_TEXT,
		REMOTE_CONTROL_TEXT,
		REMOTE_ENVIRONMENT_LABEL,
		SET_WORKING_DIRECTORY_LABEL,
		SWITCH_SIZE,
		TOOL_UI
	} from '#lib/constants/index.ts';
	import { BuiltInTool, RemoteReach } from '#lib/enums/index.ts';
	import { useAgentPairingLink } from '#lib/hooks/use-agent-pairing-link.svelte.ts';
	import { homeMode, useEnvironments } from '#lib/hooks/use-environments.svelte.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import { GitService } from '#lib/services/git.service.ts';
	import { RouterService } from '#lib/services/router.service.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { chatStore, conversationsStore, deviceStore, toolsStore } from '#lib/stores/index.ts';
	import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import type { GitHead } from '#lib/utils/git-head.ts';
	import { abbreviateHome, abbreviateWorkingDir } from '#lib/utils/index.ts';
	import { onMount, untrack } from 'svelte';

	interface Props {
		/** Called after a remote client disconnects from its host, e.g. to close the mobile drawer. */
		onDisconnect?: () => void;
	}

	let { onDisconnect }: Props = $props();

	const ROW_CLASS = CHAT_SIDE_PANEL_ROW_CLASS;
	const ROW_BUTTON_CLASS = [ROW_CLASS, CHAT_SIDE_PANEL_ROW_ACTION_CLASS];
	const SECTION_CLASS = CHAT_SIDE_PANEL_SECTION_CLASS;
	const SECTION_OPEN_CLASS = CHAT_SIDE_PANEL_SECTION_OPEN_CLASS;
	const SECTION_GAP_CLASS = CHAT_SIDE_PANEL_SECTION_GAP_CLASS;
	const ICON_CLASS = 'size-icon-md shrink-0 text-muted-foreground';

	const local = homeMode();
	const added = $derived(agentServers.active);
	const EnvironmentIcon = $derived(added ? AGENT_SERVER_ICON : local.icon);
	const environmentLabel = $derived(added ? REMOTE_ENVIRONMENT_LABEL : local.label);
	const computer = $derived(added ? agentServers.label(added) : agentServers.homeName);

	const environments = useEnvironments();
	let environmentsOpen = $state(false);

	function pickEnvironment(base: string) {
		environmentsOpen = false;
		environments.pick(base);
	}

	function addEnvironment() {
		environmentsOpen = false;
		agentServers.adding = true;
	}

	// while the socket is down the card keeps its last state and marks it offline
	let isOffline = $state(false);

	$effect(() => {
		if (serverSessions.connected || conversationsStore.switchingMode) {
			isOffline = false;

			return;
		}

		const timer = setTimeout(() => (isOffline = true), ENVIRONMENT_OFFLINE_DELAY_MS);

		return () => clearTimeout(timer);
	});

	const toolsPanel = useToolsPanel();
	const computerTools = $derived(toolsPanel.computerGroup);
	let toolsOpen = $state(false);

	/** Undefined for a tool the app has no entry for: it keeps its name. */
	function toolUi(name: string) {
		return (TOOL_UI as Partial<Record<string, (typeof TOOL_UI)[BuiltInTool]>>)[name];
	}

	const conversationId = $derived(conversationsStore.activeConversation?.id ?? null);
	const directory = $derived(
		conversationsStore.activeConversation?.cwd ?? conversationsStore.preferences.pendingCwd
	);
	// the branch is read in the session's worktree; the folder row still shows the picked folder
	const worktree = $derived(conversationsStore.activeConversation?.worktree ?? null);
	const gitDirectory = $derived(worktree ?? directory);
	// shortened as the chip under the form shows it
	const folderLabel = $derived(
		directory ? abbreviateWorkingDir(directory, toolsStore.serverHome) : SET_WORKING_DIRECTORY_LABEL
	);
	const showFolder = $derived(
		directory !== null || conversationsStore.preferences.hasEnabledCwdTools()
	);
	const canReadFiles = $derived(toolsStore.hasServerTool(BuiltInTool.SERVER_READ_FILE));
	const isBusy = $derived(conversationId !== null && chatStore.isChatLoading(conversationId));

	// Remote Access settings & pairing on the host; remote clients show their connection status to the host instead
	const isRemoteClient = $derived(agentServers.isRemoteClient);
	const canManageRemoteAccess = $derived(
		agentMode.server && !isRemoteClient && !deviceStore.isMobile
	);
	const showRemoteClientStatus = $derived(agentMode.server && isRemoteClient);
	let remoteAccessOpen = $state(false);
	let hostConnectionOpen = $state(false);

	onMount(() => {
		if (canManageRemoteAccess && remoteControl.hasAppBridge) void remoteControl.loadReach();
	});

	async function toggleRemoteAccess(next: boolean) {
		if (remoteControl.reach?.canChange === false || remoteControl.changing) return;

		const target = next ? remoteControl.defaultEnabledReach : RemoteReach.LOCAL;

		if (await remoteControl.setReach(target)) {
			if (next) {
				remoteAccessOpen = true;
			} else {
				pairing.reset();
				remoteAccessOpen = false;
			}
		}
	}
	const pairing = useAgentPairingLink(() =>
		conversationId ? RouterService.chat(conversationId) : undefined
	);
	// clear any issued pairing code when Remote Access collapses or the active environment becomes remote
	$effect(() => {
		if (!remoteAccessOpen || !canManageRemoteAccess) {
			untrack(pairing.reset);
		}
	});

	let head = $state<GitHead | null>(null);
	// the folder `head` was read in; not state, so the effect does not depend on it
	let headFor: string | null = null;

	let folderRow = $state<HTMLElement | null>(null);
	let pickerOpen = $state(false);
	let pickerQuery = $state('');

	function openPicker(): void {
		pickerQuery = '';
		pickerOpen = true;
	}

	$effect(() => {
		if (!gitDirectory || !canReadFiles) {
			head = null;

			return;
		}

		// cannot read while the socket is down: keep the last branch
		if (!serverSessions.connected) return;

		// during a run keep the branch already read for this folder and read again when it ends; read a new folder at once
		if (isBusy && headFor === gitDirectory) return;

		const controller = new AbortController();
		const reading = gitDirectory;

		void GitService.head(reading, controller.signal).then((found) => {
			if (controller.signal.aborted) return;

			head = found;
			headFor = reading;
		});

		return () => controller.abort();
	});
</script>

{#snippet chevron(open: boolean)}
	<ChevronDown
		class={[
			'ml-auto size-icon-sm shrink-0 text-muted-foreground transition-[rotate] duration-200',
			!open && '-rotate-90'
		]}
	/>
{/snippet}

<!-- the rows extend into the card padding, so their icons align with its title -->
<ul class={[CHAT_SIDE_PANEL_ROWS_CLASS, SECTION_GAP_CLASS]}>
	<li class={[SECTION_CLASS, environmentsOpen && SECTION_OPEN_CLASS]}>
		<Collapsible.Root bind:open={environmentsOpen}>
			<Collapsible.Trigger class={ROW_BUTTON_CLASS} disabled={conversationsStore.switchingMode}>
				<EnvironmentIcon class={ICON_CLASS} />

				<span class="sr-only">{AGENT_MODE_TITLE}:</span>

				<span class="truncate">{environmentLabel}</span>

				{#if isOffline}
					<span class="min-w-0 flex-1 truncate text-muted-foreground" role="status">
						{ENVIRONMENT_OFFLINE_LABEL}
					</span>
				{:else if computer}
					<span class="min-w-0 flex-1 truncate text-muted-foreground">{computer}</span>
				{/if}

				{@render chevron(environmentsOpen)}
			</Collapsible.Trigger>

			<Collapsible.Content>
				<ul class="flex flex-col">
					{#each environments.entries as entry (entry.base)}
						<li class={[ROW_BUTTON_CLASS, 'group/environment']}>
							<button
								class="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
								onclick={() => pickEnvironment(entry.base)}
								title={entry.description}
								type="button"
							>
								<entry.icon class={ICON_CLASS} />

								<span class="shrink-0">{entry.kind}</span>

								<span class="min-w-0 flex-1 truncate text-muted-foreground">{entry.name}</span>
							</button>

							{#if entry.removable}
								<button
									aria-label={`${AGENT_SERVER_TEXT.REMOVE} ${entry.name}`}
									class="shrink-0 rounded-sm text-muted-foreground opacity-0 group-hover/environment:opacity-100 hover:text-foreground focus-visible:opacity-100 pointer-coarse:opacity-100"
									onclick={() => (agentServers.removing = entry.base)}
									title={AGENT_SERVER_TEXT.REMOVE}
									type="button"
								>
									<X class="size-icon-sm" />
								</button>
							{/if}

							{#if environments.isCurrent(entry.base)}
								<Check class={ICON_CLASS} />
							{/if}
						</li>
					{/each}

					<li>
						<button class={ROW_BUTTON_CLASS} onclick={addEnvironment} type="button">
							<Plus class={ICON_CLASS} />

							<span class="min-w-0 flex-1 truncate text-left">{AGENT_SERVER_TEXT.ADD}</span>
						</button>
					</li>
				</ul>
			</Collapsible.Content>
		</Collapsible.Root>
	</li>

	{#if computerTools}
		<li class={[SECTION_CLASS, toolsOpen && SECTION_OPEN_CLASS]}>
			<Collapsible.Root bind:open={toolsOpen}>
				<Collapsible.Trigger class={ROW_BUTTON_CLASS}>
					<Wrench class={ICON_CLASS} />

					<span class="truncate">{ENVIRONMENT_TOOLS_LABEL}</span>

					<span class="text-caption text-muted-foreground tabular-nums">
						{toolsPanel.getEnabledToolCount(computerTools)}/{computerTools.tools.length}
					</span>

					{@render chevron(toolsOpen)}
				</Collapsible.Trigger>

				<Collapsible.Content>
					<ul class="flex flex-col">
						{#each computerTools.tools as entry (entry.key)}
							{@const name = entry.definition.function.name}
							{@const ui = toolUi(name)}
							{@const ToolIcon = ui?.icon ?? Wrench}

							<li>
								<label
									class={[ROW_BUTTON_CLASS, toolsPanel.isToolParentDisabled(entry) && 'opacity-50']}
								>
									<ToolIcon class={ICON_CLASS} />

									<span class="min-w-0 flex-1 truncate" title={name}>{ui?.label ?? name}</span>

									<Switch
										bind:checked={
											() => toolsPanel.isToolEnabled(entry), () => toolsPanel.toggleTool(entry)
										}
										size={deviceStore.isMobile ? SWITCH_SIZE.TOUCH : SWITCH_SIZE.DENSE}
									/>
								</label>
							</li>
						{/each}
					</ul>
				</Collapsible.Content>
			</Collapsible.Root>
		</li>
	{/if}

	{#if showFolder}
		<li bind:this={folderRow} class="relative">
			<button
				aria-expanded={pickerOpen}
				aria-haspopup="dialog"
				class={[ROW_BUTTON_CLASS, !directory && 'text-muted-foreground']}
				onclick={openPicker}
				title={directory ?? undefined}
				type="button"
			>
				<Folder class={ICON_CLASS} />

				<span class="min-w-0 truncate">{folderLabel}</span>
			</button>

			<ChatFormCurrentWorkingDirectory
				bind:query={pickerQuery}
				anchor={folderRow}
				{directory}
				isOpen={pickerOpen}
				onChange={(next) => void conversationsStore.preferences.setCwd(next)}
				onClose={() => (pickerOpen = false)}
				showChip={false}
				showWorktreeToggle={!conversationsStore.activeConversation}
				side="bottom"
			/>
		</li>
	{/if}

	{#if head}
		<li class={ROW_CLASS} title={head.label}>
			{#if head.isDetached}
				<GitCommitHorizontal class={ICON_CLASS} />
			{:else}
				<GitBranch class={ICON_CLASS} />
			{/if}

			<span class={['min-w-0 flex-1 truncate', head.isDetached && 'font-mono']}>
				{head.label}
			</span>

			<!-- the branch belongs to the worktree, not the main repository -->
			{#if worktree || head.isWorktree}
				<Tooltip.Root>
					<Tooltip.Trigger class="shrink-0 cursor-default text-muted-foreground">
						{ENVIRONMENT_WORKTREE_LABEL}
					</Tooltip.Trigger>

					<Tooltip.Content>
						{ENVIRONMENT_WORKTREE_TOOLTIP(
							abbreviateHome(gitDirectory ?? '', toolsStore.serverHome)
						)}
					</Tooltip.Content>
				</Tooltip.Root>
			{/if}
		</li>
	{/if}

	{#if canManageRemoteAccess}
		<li class={[SECTION_CLASS, remoteAccessOpen && SECTION_OPEN_CLASS]}>
			<Collapsible.Root bind:open={remoteAccessOpen}>
				<div class={ROW_BUTTON_CLASS}>
					<Collapsible.Trigger
						class="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
					>
						<Radio class={ICON_CLASS} />

						<span class="min-w-0 flex-1 truncate">{PHONE_LINK_TEXT.SECTION_LABEL}</span>
					</Collapsible.Trigger>

					{#if remoteControl.hasAppBridge}
						{#if remoteControl.changing}
							<LoaderCircle class="size-3.5 shrink-0 animate-spin text-muted-foreground" />
						{/if}

						<Switch
							aria-label={PHONE_LINK_TEXT.SECTION_LABEL}
							bind:checked={() => remoteControl.isExposed, (next) => void toggleRemoteAccess(next)}
							disabled={remoteControl.reach?.canChange === false || !!remoteControl.changing}
							size={deviceStore.isMobile ? SWITCH_SIZE.TOUCH : SWITCH_SIZE.DENSE}
						/>
					{/if}

					<button
						aria-expanded={remoteAccessOpen}
						aria-label={PHONE_LINK_TEXT.SECTION_LABEL}
						class="flex h-full shrink-0 cursor-pointer items-center text-muted-foreground"
						onclick={() => (remoteAccessOpen = !remoteAccessOpen)}
						type="button"
					>
						<ChevronDown
							class={[
								'size-icon-sm transition-[rotate] duration-200',
								!remoteAccessOpen && '-rotate-90'
							]}
						/>
					</button>
				</div>

				<Collapsible.Content>
					<div class="px-2 pt-1 pb-3">
						<ServerPairingPanel
							autoGenerate={remoteAccessOpen}
							compact
							computer={computer || REMOTE_CONTROL_TEXT.THIS_COMPUTER}
							hint={PHONE_LINK_TEXT.HINT}
							pairLabel={PHONE_LINK_TEXT.LABEL}
							{pairing}
							showCode
						/>
					</div>
				</Collapsible.Content>
			</Collapsible.Root>
		</li>
	{:else if showRemoteClientStatus}
		<li class={[SECTION_CLASS, hostConnectionOpen && SECTION_OPEN_CLASS]}>
			<Collapsible.Root bind:open={hostConnectionOpen}>
				<Collapsible.Trigger class={ROW_BUTTON_CLASS}>
					<Laptop class={ICON_CLASS} />

					<span class="min-w-0 flex-1 truncate text-left">
						{isOffline
							? REMOTE_CLIENT_TEXT.OFFLINE_FROM(agentServers.activeHostName)
							: REMOTE_CLIENT_TEXT.CONNECTED_TO(agentServers.activeHostName)}
					</span>

					<span
						class={[
							'size-2 shrink-0 rounded-full',
							isOffline ? 'bg-muted-foreground/50' : 'bg-fill-success'
						]}
					></span>

					{@render chevron(hostConnectionOpen)}
				</Collapsible.Trigger>

				<Collapsible.Content>
					<div class="px-2 pt-1 pb-3">
						<RemoteClientPanel compact {onDisconnect} />
					</div>
				</Collapsible.Content>
			</Collapsible.Root>
		</li>
	{/if}
</ul>
