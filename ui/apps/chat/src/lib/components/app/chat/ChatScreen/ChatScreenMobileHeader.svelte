<script lang="ts">
	import { HOME_TILDE, SET_WORKING_DIRECTORY_LABEL } from '#lib/constants/index.ts';
	import { conversationsStore, toolsStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { lastPathSegment } from '#lib/utils/index.ts';

	interface Props {
		/** Opens the chat form's working directory picker. */
		onWorkingDirectoryClick?: () => void;
	}

	let { onWorkingDirectoryClick }: Props = $props();

	const title = $derived(conversationsStore.activeConversation?.name || 'New chat');
	const directory = $derived(
		serverSessions.projectFolder(conversationsStore.activeConversation) ??
			conversationsStore.preferences.pendingCwd
	);
	const showWorkingDirectory = $derived(conversationsStore.preferences.hasEnabledCwdTools());
	// the folder's own name: the full path does not fit between the corner keys
	const directoryLabel = $derived(
		!directory
			? SET_WORKING_DIRECTORY_LABEL
			: directory === toolsStore.serverHome
				? HOME_TILDE
				: lastPathSegment(directory)
	);
</script>

<!-- a phone's chat header, between the menu and environment keys: the chat's title and,
     under it, its working directory, which opens the picker -->
<div
	class="sidebar-reveal-pin-top pointer-events-none fixed top-(--corner-control-top) inset-x-[4.75rem] z-20 flex h-10 flex-col items-center justify-center text-center"
>
	<p class="w-full truncate text-body leading-5 font-semibold">{title}</p>

	{#if showWorkingDirectory}
		<button
			class="pointer-events-auto max-w-full truncate text-body-sm leading-4 text-muted-foreground"
			onclick={onWorkingDirectoryClick}
			title={directory ?? undefined}
			type="button"
		>
			{directoryLabel}
		</button>
	{/if}
</div>
