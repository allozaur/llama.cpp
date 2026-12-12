<!--
	Where the conversation's tools run, as a card of the chat screen's side panel: the computer, the
	working directory and, when that is inside a git repository, the branch it is on. The computer
	is llama-server's own so far, the one place there is; the folder opens the working directory
	picker. The branch is read from the repository's files, again once a run ends, since the agent
	may have switched it. The folder opens a working directory picker of the card's own, under its
	row, so the choice is made where it is shown.
-->
<script lang="ts">
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import {
		ChevronDown,
		ChevronRight,
		Folder,
		GitBranch,
		GitCommitHorizontal,
		Laptop,
		Wrench
	} from '@lucide/svelte';
	import { ChatFormCurrentWorkingDirectory } from '#lib/chat/components/app/chat/index.ts';
	import {
		CHAT_SIDE_PANEL_ROW_CLASS,
		CHAT_SIDE_PANEL_ROWS_CLASS,
		ENVIRONMENT_THIS_COMPUTER_LABEL,
		ENVIRONMENT_TOOLS_LABEL,
		ENVIRONMENT_WORKTREE_LABEL,
		ENVIRONMENT_WORKTREE_TOOLTIP,
		FOLDERS_COUNT_LABEL,
		SET_WORKING_DIRECTORY_LABEL,
		SWITCH_SIZE,
		TOOL_UI
	} from '#lib/chat/constants/index.ts';
	import { BuiltInTool } from '#lib/chat/enums/index.ts';
	import { useToolsPanel } from '#lib/chat/hooks/use-tools-panel.svelte.ts';
	import { GitService } from '#lib/chat/services/git.service.ts';
	import {
		agenticStore,
		chatStore,
		conversationsStore,
		deviceStore,
		toolsStore
	} from '#lib/chat/stores/index.ts';
	import type { GitHead } from '#lib/chat/utils/git-head.ts';
	import {
		abbreviateHome,
		abbreviateWorkingDir,
		canPickNativeFolders,
		pickNativeFolders
	} from '#lib/chat/utils/index.ts';
	import { page } from '$app/state';

	const ROW_CLASS = CHAT_SIDE_PANEL_ROW_CLASS;
	const ICON_CLASS = 'size-icon-md shrink-0 text-muted-foreground';

	// the tools this computer lends the conversation: how many are on, and each one's switch
	// behind the row that counts them
	const toolsPanel = useToolsPanel();
	const computerTools = $derived(toolsPanel.computerGroup);
	let toolsOpen = $state(false);

	/** How a tool is drawn where it is known by name; one the app has no entry for keeps its name. */
	function toolUi(name: string) {
		return (TOOL_UI as Partial<Record<string, (typeof TOOL_UI)[BuiltInTool]>>)[name];
	}

	const conversationId = $derived(conversationsStore.activeConversation?.id ?? null);
	const directory = $derived(
		conversationsStore.activeConversation?.cwd ?? conversationsStore.preferences.pendingCwd
	);
	// the session's own worktree, where its tools work: the branch is read there, and its path is
	// what a hover over the Worktree label shows; the folder row keeps the folder picked
	const worktree = $derived(conversationsStore.activeConversation?.worktree ?? null);
	const gitDirectory = $derived(worktree ?? directory);
	const folders = $derived(conversationsStore.preferences.folders);
	// the folders as the chip under the form shows them: one by its path shortened the same way,
	// more by how many
	const folderLabel = $derived(
		folders.length === 0
			? SET_WORKING_DIRECTORY_LABEL
			: folders.length === 1
				? abbreviateWorkingDir(folders[0], toolsStore.serverHome)
				: FOLDERS_COUNT_LABEL(folders.length)
	);
	// the working directory matters while the tools that use it are on; one already set stays shown
	const showFolder = $derived(
		directory !== null || conversationsStore.preferences.hasEnabledCwdTools()
	);
	const canReadFiles = $derived(toolsStore.hasServerTool(BuiltInTool.SERVER_READ_FILE));
	const isBusy = $derived(
		conversationId !== null &&
			(chatStore.isChatLoading(conversationId) || agenticStore.isRunning(conversationId))
	);

	let head = $state<GitHead | null>(null);
	// the folder `head` was read in, kept out of the effect's dependencies
	let headFor: string | null = null;

	// the card's own picker, opened under the folder's row and as wide as it
	let folderRow = $state<HTMLElement | null>(null);
	let pickerOpen = $state(false);
	let pickerQuery = $state('');

	// Add folder, as under the chat form: the Finder's picker in Llama Code's macOS app, else the card's
	async function openPicker(): Promise<void> {
		if (canPickNativeFolders()) {
			const picked = await pickNativeFolders();

			if (picked.length > 0) await chatStore.setFolders([...folders, ...picked]);

			return;
		}

		pickerQuery = '';
		pickerOpen = true;
	}

	// the same commit as the chat form's: a folder picked is added, clearing drops them all
	async function changeDirectory(next: string | null): Promise<void> {
		await chatStore.setFolders(next?.trim() ? [...folders, next] : []);
	}

	$effect(() => {
		if (!gitDirectory || !canReadFiles) {
			head = null;

			return;
		}

		// what it showed for this folder stays up through a run, and is read again when the run
		// ends; a folder not read yet (a chat that starts running at once) is read right away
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

<div class="flex flex-col gap-2">
	<!-- the rows reach out to the card's padding, so their icons stand under its title -->
	<ul class={CHAT_SIDE_PANEL_ROWS_CLASS}>
		<li class={ROW_CLASS}>
			<Laptop class={ICON_CLASS} />

			<span class="truncate">{ENVIRONMENT_THIS_COMPUTER_LABEL}</span>
		</li>

		{#if computerTools}
			<li>
				<button
					aria-expanded={toolsOpen}
					class={[ROW_CLASS, 'cursor-pointer hover:bg-(--action-ghost-hover)']}
					onclick={() => (toolsOpen = !toolsOpen)}
					type="button"
				>
					<Wrench class={ICON_CLASS} />

					<span class="truncate">{ENVIRONMENT_TOOLS_LABEL}</span>

					<span class="text-caption text-muted-foreground tabular-nums">
						{toolsPanel.getEnabledToolCount(computerTools)}/{computerTools.tools.length}
					</span>

					{#if toolsOpen}
						<ChevronDown class="ml-auto size-icon-sm shrink-0 text-muted-foreground" />
					{:else}
						<ChevronRight class="ml-auto size-icon-sm shrink-0 text-muted-foreground" />
					{/if}
				</button>

				{#if toolsOpen}
					<ul class="flex flex-col">
						{#each computerTools.tools as entry (entry.key)}
							{@const name = entry.definition.function.name}
							{@const ui = toolUi(name)}
							{@const ToolIcon = ui?.icon ?? Wrench}

							<li>
								<!-- the whole row is the switch's label -->
								<label
									class={[
										ROW_CLASS,
										'cursor-pointer hover:bg-(--action-ghost-hover)',
										toolsPanel.isToolParentDisabled(entry) && 'opacity-50'
									]}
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
				{/if}
			</li>
		{/if}

		{#if showFolder}
			<li bind:this={folderRow} class="relative">
				<button
					aria-expanded={pickerOpen}
					aria-haspopup="dialog"
					class={[
						ROW_CLASS,
						'cursor-pointer hover:bg-(--action-ghost-hover)',
						!directory && 'text-muted-foreground'
					]}
					onclick={() => void openPicker()}
					title={folders.join('\n') || undefined}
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
					onChange={(next) => void changeDirectory(next)}
					onClose={() => (pickerOpen = false)}
					showChip={false}
					showWorktreeToggle={!page.params.id}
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

				<!-- the folder is a worktree of the repository: the branch is that worktree's own -->
				{#if worktree || head.isWorktree}
					{@const path = worktree ?? gitDirectory}

					<Tooltip.Root>
						<Tooltip.Trigger class="shrink-0 cursor-default text-muted-foreground">
							{ENVIRONMENT_WORKTREE_LABEL}
						</Tooltip.Trigger>

						<Tooltip.Content>
							{ENVIRONMENT_WORKTREE_TOOLTIP(abbreviateHome(path ?? '', toolsStore.serverHome))}
						</Tooltip.Content>
					</Tooltip.Root>
				{/if}
			</li>
		{/if}
	</ul>
</div>
