<script lang="ts">
	import { MessageSquareText, Plus } from '@lucide/svelte';
	import { DialogSystemMessageEdit } from '#lib/components/app/index.ts';
	import {
		CHAT_SIDE_PANEL_ROW_CLASS,
		SYSTEM_MESSAGE_PANEL_TEXT as TEXT,
		SYSTEM_MESSAGE_PLACEHOLDER
	} from '#lib/constants/index.ts';
	import { MessageRole } from '#lib/enums/index.ts';
	import { chatStore, conversationsStore } from '#lib/stores/index.ts';

	const ICON_CLASS = 'size-icon-md shrink-0 text-muted-foreground';

	interface Props {
		disabled?: boolean;
	}

	let { disabled = false }: Props = $props();

	let isEditing = $state(false);

	// the session's own, or the one written for a chat not sent yet; a placeholder is one nobody
	// has written
	const content = $derived.by(() => {
		const written = conversationsStore.activeConversation
			? conversationsStore.activeMessages.find((message) => message.role === MessageRole.SYSTEM)
					?.content
			: chatStore.pendingSystemMessage;

		return written && written !== SYSTEM_MESSAGE_PLACEHOLDER ? written.trim() : '';
	});
</script>

<!-- the message itself, a few lines of it, opens the dialog it is written in; a session with none
     offers to write one -->
<ul class="-mx-2 flex flex-col">
	<li>
		{#if content}
			<button
				aria-label={TEXT.EDIT}
				class="flex w-full cursor-pointer gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-(--action-ghost-hover) disabled:pointer-events-none disabled:opacity-50"
				{disabled}
				onclick={() => (isEditing = true)}
				type="button"
			>
				<MessageSquareText class={[ICON_CLASS, 'mt-0.5']} />

				<span class="line-clamp-4 min-w-0 whitespace-pre-wrap break-words text-muted-foreground">
					{content}
				</span>
			</button>
		{:else}
			<button
				class={[
					CHAT_SIDE_PANEL_ROW_CLASS,
					'cursor-pointer text-muted-foreground hover:bg-(--action-ghost-hover) disabled:pointer-events-none disabled:opacity-50'
				]}
				{disabled}
				onclick={() => (isEditing = true)}
				type="button"
			>
				<Plus class={ICON_CLASS} />

				<span class="min-w-0 truncate">{TEXT.ADD}</span>
			</button>
		{/if}
	</li>
</ul>

<DialogSystemMessageEdit
	bind:open={isEditing}
	{content}
	onSave={(next) => chatStore.saveSystemPrompt(next)}
/>
