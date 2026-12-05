<!--
	Where the conversation's tools run, as a card of the chat screen's side panel: the computer, the
	working directory and, when that is inside a git repository, the branch it is on. The computer
	is llama-server's own so far, the one place there is; the folder opens the working directory
	picker. The branch is read from the repository's files, again once a run ends, since the agent
	may have switched it. The folder opens a working directory picker of the card's own, under its
	row, so the choice is made where it is shown.
-->
<script lang="ts">
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { Folder, GitBranch, GitCommitHorizontal, Laptop } from '@lucide/svelte';
	import ChatFormCurrentWorkingDirectory from '#lib/components/app/chat/ChatForm/ChatFormCurrentWorkingDirectory/ChatFormCurrentWorkingDirectory.svelte';
	import {
		CHAT_SIDE_PANEL_ROW_CLASS,
		ENVIRONMENT_THIS_COMPUTER_LABEL,
		ENVIRONMENT_WORKTREE_LABEL,
		ENVIRONMENT_WORKTREE_TOOLTIP,
		SET_WORKING_DIRECTORY_LABEL
	} from '#lib/constants/index.ts';
	import { BuiltInTool } from '#lib/enums/index.ts';
	import { GitService } from '#lib/services/git.service.ts';
	import { agenticStore, chatStore, conversationsStore, toolsStore } from '#lib/stores/index.ts';
	import type { GitHead } from '#lib/utils/git-head.ts';
	import { abbreviateHome, abbreviateWorkingDir } from '#lib/utils/index.ts';
	import { page } from '$app/state';

	const ROW_CLASS = CHAT_SIDE_PANEL_ROW_CLASS;
	const ICON_CLASS = 'size-icon-md shrink-0 text-muted-foreground';

	const conversationId = $derived(conversationsStore.activeConversation?.id ?? null);
	const directory = $derived(
		conversationsStore.activeConversation?.cwd ?? conversationsStore.preferences.pendingCwd
	);
	// the session's own worktree, where its tools work: the branch is read there, and its path is
	// what a hover over the Worktree label shows; the folder row keeps the folder picked
	const worktree = $derived(conversationsStore.activeConversation?.worktree ?? null);
	const gitDirectory = $derived(worktree ?? directory);
	// the path as the chip under the form shows it, shortened the same way
	const folderLabel = $derived(
		directory ? abbreviateWorkingDir(directory, toolsStore.serverHome) : SET_WORKING_DIRECTORY_LABEL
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

	function openPicker(): void {
		pickerQuery = '';
		pickerOpen = true;
	}

	// the same commit as the chat form's: the preference, and a note in the conversation once it has one
	async function changeDirectory(next: string | null): Promise<void> {
		await conversationsStore.preferences.setCwd(next);

		if (conversationsStore.activeConversation)
			await chatStore.recordCwdChange(next?.trim() || null);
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
	<ul class="-mx-2 flex flex-col">
		<li class={ROW_CLASS}>
			<Laptop class={ICON_CLASS} />

			<span class="truncate">{ENVIRONMENT_THIS_COMPUTER_LABEL}</span>
		</li>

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
					onChange={(next) => void changeDirectory(next)}
					onClose={() => (pickerOpen = false)}
					showChip={false}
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
