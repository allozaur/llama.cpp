<script lang="ts">
	import { Folder, FolderX } from '@lucide/svelte';
	import { Folders } from '@lucide/svelte';
	import {
		CWD_SET_LABEL,
		CWD_WORKTREE_AT_LABEL,
		CWD_WORKTREE_BRANCH_TOOLTIP,
		FOLDERS_SET_LABEL,
		PATH_SEPARATOR
	} from '#lib/chat/constants/index.ts';
	import type { DatabaseMessage } from '#lib/chat/types/index.ts';
	import { parseCwdMessage, parseFoldersMessage } from '#lib/chat/utils/index.ts';

	interface Props {
		class?: string;
		message: DatabaseMessage;
	}

	let { class: className = '', message }: Props = $props();

	// Parse the synthetic message content in the UI so the row reuses the
	// exact same text the model saw, including any guidance suffix.
	let info = $derived(parseCwdMessage(message.content));
	// more than one folder: each by its short path, its copy in a worktree and branch on hover
	let folders = $derived(info ? null : parseFoldersMessage(message.content));

	const worktreeOf = $derived(info?.worktreeOf ?? null);
	// the worktree is in the repository: its place there says enough, the full path is the hover
	const worktreeShown = $derived(
		worktreeOf && info?.path?.startsWith(`${worktreeOf.path}${PATH_SEPARATOR}`)
			? info.path.slice(worktreeOf.path.length + PATH_SEPARATOR.length)
			: info?.display
	);
</script>

{#if folders}
	<div class="text-muted-foreground flex items-center gap-2 py-1.5 {className}">
		<Folders class="text-muted-foreground/60 h-3.5 w-3.5 shrink-0" />

		<span class="text-foreground/80 text-label shrink-0 whitespace-nowrap">{FOLDERS_SET_LABEL}</span
		>

		<!-- the folders share the line, each giving way at its end -->
		<span class="flex min-w-0 items-center gap-2">
			{#each folders as folder, i (folder.path)}
				<span
					class="font-mono text-foreground/90 text-body-sm min-w-0 truncate"
					title={folder.worktree
						? `${folder.path}\n${folder.worktree.path}\n${CWD_WORKTREE_BRANCH_TOOLTIP(folder.worktree.branch)}`
						: folder.path}
				>
					{folder.display}{i < folders.length - 1 ? ',' : ''}
				</span>
			{/each}
		</span>
	</div>
{:else if info}
	<div class="text-muted-foreground flex items-center gap-2 py-1.5 {className}">
		{#if info.path === null}
			<FolderX class="text-muted-foreground/60 size-icon-sm shrink-0" />

			<span class="text-foreground/80 text-label">Working directory cleared</span>
		{:else}
			<Folder class="text-muted-foreground/60 h-3.5 w-3.5 shrink-0" />

			<!-- the words stay on one line; a long path gives way, cut at its end. In a worktree the
			     folder picked leads, then where the worktree is, the branch on hover -->
			<span class="text-foreground/80 text-label shrink-0 whitespace-nowrap">{CWD_SET_LABEL}</span>

			<!-- beside a worktree, the folder keeps its room up to half the line, and the worktree's
			     longer path is the one that gives way -->
			<span
				class={[
					'font-mono text-foreground/90 text-body-sm truncate',
					worktreeOf ? 'max-w-1/2 shrink-0' : 'min-w-0'
				]}
				title={worktreeOf?.path ?? info.path}
			>
				{worktreeOf ? worktreeOf.display : info.display}
			</span>

			{#if worktreeOf}
				<span class="text-foreground/80 text-label shrink-0 whitespace-nowrap">
					{CWD_WORKTREE_AT_LABEL}
				</span>

				<span
					class="font-mono text-foreground/90 text-body-sm min-w-0 truncate"
					title={`${info.path}\n${CWD_WORKTREE_BRANCH_TOOLTIP(worktreeOf.branch)}`}
				>
					{worktreeShown}
				</span>
			{/if}
		{/if}
	</div>
{/if}
