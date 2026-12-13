<script lang="ts">
	import {
		DialogConversationArchive,
		DialogConversationDelete,
		DialogConversationRename
	} from '#lib/components/app/index.ts';
	import { conversationsStore, uiStore } from '#lib/stores/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		/** A conversation was filed away, so it leaves the sidebar. */
		onArchived: () => void;
	}

	let { onArchived }: Props = $props();

	let renameDraft = $state('');
	let renameOriginalTitle = $state('');

	let renameTarget = $derived(
		conversationsStore.conversations.find((conv) => conv.id === uiStore.conversationRenameId)
	);

	let renameTargetId = $derived(renameTarget?.id);

	// a fresh draft every time the rename dialog opens, not when the conversation changes under it
	$effect.pre(() => {
		if (!renameTargetId) return;

		untrack(() => {
			renameOriginalTitle = renameTarget?.name ?? '';
			renameDraft = renameOriginalTitle;
		});
	});

	async function handleRenameConfirm() {
		const id = renameTarget?.id;

		if (!id) return;

		const nextName = renameDraft.trim();

		if (!nextName || nextName === renameOriginalTitle.trim()) return;

		await conversationsStore.updateConversationName(id, nextName);

		uiStore.conversationRenameId = null;
	}

	function handleRenameCancel() {
		uiStore.conversationRenameId = null;
		renameDraft = '';
		renameOriginalTitle = '';
	}

	async function handleDeleteConfirm() {
		const id = uiStore.conversationDeleteId;

		uiStore.conversationDeleteId = null;

		if (!id) return;

		await conversationsStore.deleteConversation(id, { deleteWithForks: false });
	}

	function handleDeleteCancel() {
		uiStore.conversationDeleteId = null;
	}

	async function handleArchiveConfirm() {
		const id = uiStore.conversationArchiveId;

		uiStore.conversationArchiveId = null;

		if (!id) return;

		await conversationsStore.setConversationArchived(id, true);
		onArchived();
	}

	function handleArchiveCancel() {
		uiStore.conversationArchiveId = null;
	}
</script>

<DialogConversationRename
	bind:open={() => !!renameTarget, (open) => !open && handleRenameCancel()}
	bind:value={renameDraft}
	currentTitle={renameOriginalTitle}
	onCancel={handleRenameCancel}
	onConfirm={handleRenameConfirm}
/>

<DialogConversationArchive
	bind:open={() => uiStore.conversationArchiveId !== null, (open) => !open && handleArchiveCancel()}
	onCancel={handleArchiveCancel}
	onConfirm={handleArchiveConfirm}
/>

<DialogConversationDelete
	bind:open={() => uiStore.conversationDeleteId !== null, (open) => !open && handleDeleteCancel()}
	onCancel={handleDeleteCancel}
	onConfirm={handleDeleteConfirm}
/>
