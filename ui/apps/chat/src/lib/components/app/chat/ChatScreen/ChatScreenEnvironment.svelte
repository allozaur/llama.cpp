<!--
	Where the conversation's tools run, as a card of the chat screen's side panel: the computer, the
	working directory and, when that is inside a git repository, the branch it is on. The computer
	is llama-server's own so far, the one place there is; the folder opens the working directory
	picker. The branch is read from the repository's files, again once a run ends, since the agent
	may have switched it.
-->
<script lang="ts">
	import { Folder, GitBranch, GitCommitHorizontal, Laptop } from '@lucide/svelte';
	import {
		CHAT_SIDE_PANEL_ROW_CLASS,
		ENVIRONMENT_PANEL_TITLE,
		ENVIRONMENT_THIS_COMPUTER_LABEL,
		HOME_TILDE,
		SET_WORKING_DIRECTORY_LABEL
	} from '#lib/constants/index.ts';
	import { BuiltInTool } from '#lib/enums/index.ts';
	import { GitService } from '#lib/services/git.service.ts';
	import {
		agenticStore,
		chatSidePanelStore,
		chatStore,
		conversationsStore,
		toolsStore
	} from '#lib/stores/index.ts';
	import type { GitHead } from '#lib/utils/git-head.ts';
	import { parentPath } from '#lib/utils/git-head.ts';
	import { abbreviateHome, lastPathSegment } from '#lib/utils/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		/** What the title row ends with: the card's way back to its popover. */
		action?: Snippet;
	}

	let { action }: Props = $props();

	const ROW_CLASS = CHAT_SIDE_PANEL_ROW_CLASS;
	const ICON_CLASS = 'size-icon-md shrink-0 text-muted-foreground';

	const conversationId = $derived(conversationsStore.activeConversation?.id ?? null);
	const directory = $derived(
		conversationsStore.activeConversation?.cwd ?? conversationsStore.preferences.pendingCwd
	);
	// the folder's own name leads, with where it sits after it: the end of a long path is what
	// tells two folders apart
	const isHome = $derived(directory !== null && directory === toolsStore.serverHome);
	const folderName = $derived(
		!directory ? SET_WORKING_DIRECTORY_LABEL : isHome ? HOME_TILDE : lastPathSegment(directory)
	);
	const folderParent = $derived(
		!directory || isHome ? '' : abbreviateHome(parentPath(directory), toolsStore.serverHome)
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

	$effect(() => {
		if (!directory || !canReadFiles) {
			head = null;

			return;
		}

		// what it showed stays up through a run, and is read again when the run ends
		if (isBusy) return;

		const controller = new AbortController();

		void GitService.head(directory, controller.signal).then((found) => {
			if (!controller.signal.aborted) head = found;
		});

		return () => controller.abort();
	});
</script>

<div class="flex flex-col gap-2">
	<div class="flex items-center gap-2">
		<span class="font-medium">{ENVIRONMENT_PANEL_TITLE}</span>

		{#if action}
			<span class="ml-auto flex shrink-0">{@render action()}</span>
		{/if}
	</div>

	<!-- the rows reach out to the card's padding, so their icons stand under its title -->
	<ul class="-mx-2 flex flex-col">
		<li class={ROW_CLASS}>
			<Laptop class={ICON_CLASS} />

			<span class="truncate">{ENVIRONMENT_THIS_COMPUTER_LABEL}</span>
		</li>

		{#if showFolder}
			<li>
				<button
					class={[
						ROW_CLASS,
						'cursor-pointer hover:bg-(--action-ghost-hover)',
						!directory && 'text-muted-foreground'
					]}
					onclick={() => chatSidePanelStore.openWorkingDirectoryPicker?.()}
					title={directory ?? undefined}
					type="button"
				>
					<Folder class={ICON_CLASS} />

					<span class="shrink-0 truncate">{folderName}</span>

					{#if folderParent}
						<span class="min-w-0 truncate text-muted-foreground">· {folderParent}</span>
					{/if}
				</button>
			</li>
		{/if}

		{#if head}
			<li class={ROW_CLASS} title={head.label}>
				{#if head.isDetached}
					<GitCommitHorizontal class={ICON_CLASS} />
				{:else}
					<GitBranch class={ICON_CLASS} />
				{/if}

				<span class={['truncate', head.isDetached && 'font-mono']}>{head.label}</span>
			</li>
		{/if}
	</ul>
</div>
