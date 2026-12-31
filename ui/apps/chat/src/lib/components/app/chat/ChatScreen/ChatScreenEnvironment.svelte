<script lang="ts">
	import ChatScreenRemoteAccess from './ChatScreenRemoteAccess.svelte';
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import {
		ChevronDown,
		Folder,
		FolderOpen,
		GitBranch,
		GitCommitHorizontal,
		Wrench
	} from '@lucide/svelte';
	import { ChatFormCurrentWorkingDirectory } from '#lib/components/app/chat/index.ts';
	import {
		AGENT_MODE_TITLE,
		AGENT_SERVER_ICON,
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
		REMOTE_ENVIRONMENT_LABEL,
		SET_WORKING_DIRECTORY_LABEL,
		SWITCH_SIZE,
		TOOL_UI,
		TRAILING_SLASHES_REGEX
	} from '#lib/constants/index.ts';
	import { BuiltInTool } from '#lib/enums/index.ts';
	import { homeMode } from '#lib/hooks/use-environments.svelte.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import { GitService } from '#lib/services/git.service.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { chatStore, conversationsStore, deviceStore, toolsStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import type { GitHead } from '#lib/utils/git-head.ts';
	import { abbreviateWorkingDir } from '#lib/utils/index.ts';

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
		serverSessions.projectFolder(conversationsStore.activeConversation) ??
			conversationsStore.preferences.pendingCwd
	);
	// the branch is read in the session's worktree; the folder row still shows the picked folder
	const worktree = $derived(conversationsStore.activeConversation?.worktree ?? null);
	const gitDirectory = $derived(
		worktree ?? conversationsStore.activeConversation?.cwd ?? directory
	);
	// shortened as the chip under the form shows it
	const folderLabel = $derived(
		directory ? abbreviateWorkingDir(directory, toolsStore.serverHome) : SET_WORKING_DIRECTORY_LABEL
	);
	const showFolder = $derived(
		directory !== null || conversationsStore.preferences.hasEnabledCwdTools()
	);
	const canReadFiles = $derived(toolsStore.hasServerTool(BuiltInTool.SERVER_READ_FILE));
	const isBusy = $derived(conversationId !== null && chatStore.isChatLoading(conversationId));

	let head = $state<GitHead | null>(null);
	// The same path on another computer can point to a different checkout.
	let headFor: { directory: string; environment: string } | undefined;

	let folderRow = $state<HTMLElement | null>(null);
	let folderOpen = $state(false);
	let gitOpen = $state(false);
	const worktreePath = $derived(worktree ?? (head?.isWorktree ? head.root : undefined));
	const repository = $derived(
		head?.repository?.replace(TRAILING_SLASHES_REGEX, '') !==
			directory?.replace(TRAILING_SLASHES_REGEX, '')
			? head?.repository
			: undefined
	);
	let pickerOpen = $state(false);
	let pickerQuery = $state('');

	function openPicker(): void {
		pickerQuery = '';
		pickerOpen = true;
	}

	$effect(() => {
		const environment = serverSessions.environment;

		if (
			!canReadFiles ||
			headFor?.directory !== gitDirectory ||
			headFor?.environment !== environment
		) {
			head = null;
			headFor = undefined;
		}

		// cannot read while the socket is down: keep the last branch
		if (!gitDirectory || !canReadFiles || !serverSessions.connected) return;

		// during a run keep the branch already read for this folder and read again when it ends; read a new folder at once
		if (isBusy && headFor) return;

		const controller = new AbortController();
		const reading = gitDirectory;

		void GitService.head(reading, controller.signal).then((found) => {
			if (controller.signal.aborted) return;

			head = found;
			headFor = { directory: reading, environment };
		});

		return () => controller.abort();
	});

	$effect(() => {
		if (
			!gitOpen ||
			!head?.repository ||
			head.isDetached ||
			head.commit ||
			!serverSessions.connected
		)
			return;

		const controller = new AbortController();
		const current = head;

		void GitService.branchCommit(head.repository, head.label, controller.signal).then((commit) => {
			if (!controller.signal.aborted && commit && current === head) current.commit = commit;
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

{#snippet environmentSummary()}
	<EnvironmentIcon class={ICON_CLASS} />

	<span class="sr-only">{AGENT_MODE_TITLE}:</span>

	<span class="shrink-0">{environmentLabel}</span>

	{#if computer}
		<span class="min-w-0 flex-1 truncate text-left text-muted-foreground" title={computer}
			>{computer}</span
		>
	{/if}

	{#if isOffline}
		<span class="shrink-0 text-muted-foreground" role="status">{ENVIRONMENT_OFFLINE_LABEL}</span>
	{:else if agentServers.isRemoteClient && serverSessions.connected}
		<span class="size-2 shrink-0 rounded-full bg-fill-success"></span>
	{/if}
{/snippet}

<!-- the rows extend into the card padding, so their icons align with its title -->
<ul class={[CHAT_SIDE_PANEL_ROWS_CLASS, SECTION_GAP_CLASS]}>
	<li class={ROW_CLASS}>
		{@render environmentSummary()}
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

	{#if showFolder || worktree}
		<li bind:this={folderRow} class={['relative', SECTION_CLASS, folderOpen && SECTION_OPEN_CLASS]}>
			<Collapsible.Root bind:open={folderOpen}>
				{#if directory || worktree}
					<Collapsible.Trigger class={ROW_BUTTON_CLASS}>
						<Folder class={ICON_CLASS} />

						<span class="min-w-0 truncate" title={directory ?? worktree ?? undefined}
							>{directory ? folderLabel : worktree}</span
						>

						{@render chevron(folderOpen)}
					</Collapsible.Trigger>

					<Collapsible.Content>
						<button
							aria-expanded={pickerOpen}
							aria-haspopup="dialog"
							aria-label={directory ? 'Change working directory' : SET_WORKING_DIRECTORY_LABEL}
							class={[
								CHAT_SIDE_PANEL_ROW_ACTION_CLASS,
								'flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-caption'
							]}
							onclick={openPicker}
							title={directory ?? undefined}
							type="button"
						>
							<FolderOpen class={ICON_CLASS} />

							<span class="min-w-0 break-all">{directory ?? SET_WORKING_DIRECTORY_LABEL}</span>
						</button>
					</Collapsible.Content>
				{:else}
					<button
						aria-expanded={pickerOpen}
						aria-haspopup="dialog"
						class={[ROW_BUTTON_CLASS, 'text-muted-foreground']}
						onclick={openPicker}
						type="button"
					>
						<Folder class={ICON_CLASS} />{SET_WORKING_DIRECTORY_LABEL}
					</button>
				{/if}
			</Collapsible.Root>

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

	{#if head || worktree}
		<li class={[SECTION_CLASS, gitOpen && SECTION_OPEN_CLASS]}>
			<Collapsible.Root bind:open={gitOpen}>
				<Collapsible.Trigger class={ROW_BUTTON_CLASS}>
					{#if head?.isDetached}
						<GitCommitHorizontal class={ICON_CLASS} />
					{:else}
						<GitBranch class={ICON_CLASS} />
					{/if}

					<span class="min-w-0 truncate" title={head?.label ?? worktree ?? undefined}>
						{head?.label ?? ENVIRONMENT_WORKTREE_LABEL}
					</span>

					{#if head && worktreePath}
						<Badge class="px-1.5 py-0 text-caption-sm font-normal" variant="secondary">
							{ENVIRONMENT_WORKTREE_LABEL}
						</Badge>
					{/if}

					{@render chevron(gitOpen)}
				</Collapsible.Trigger>

				<Collapsible.Content>
					<dl class="flex flex-col gap-2 px-2 py-2 text-caption break-all">
						{#if head && !head.isDetached}
							<div>
								<dt class="text-muted-foreground">Branch</dt>

								<dd>{head.label}</dd>
							</div>
						{/if}

						{#if head?.commit || head?.isDetached}
							<div>
								<dt class="text-muted-foreground">
									{head.isDetached ? 'Detached HEAD' : 'Commit'}
								</dt>

								<dd class="font-mono">{head.commit ?? head.label}</dd>
							</div>
						{/if}

						{#if worktreePath}
							<div>
								<dt class="text-muted-foreground">{ENVIRONMENT_WORKTREE_LABEL}</dt>

								<dd>{worktreePath}</dd>
							</div>
						{/if}

						{#if repository}
							<div>
								<dt class="text-muted-foreground">Repository</dt>

								<dd>{repository}</dd>
							</div>
						{/if}
					</dl>
				</Collapsible.Content>
			</Collapsible.Root>
		</li>
	{/if}

	<ChatScreenRemoteAccess />
</ul>
