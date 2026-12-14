<script lang="ts">
	// The conversation's background tasks, one row each: what the dialog lists, and the chat
	// screen's side panel once the list is docked there.
	import ChatFormBackgroundTaskRow from '#lib/chat/components/app/chat/ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTaskRow.svelte';
	import { BACKGROUND_TASKS_EMPTY_LABEL } from '#lib/chat/constants/index.ts';
	import { backgroundTasksStore } from '#lib/chat/stores/index.ts';

	interface Props {
		class?: string;
		/** A narrow list (the side panel): see the row. */
		compact?: boolean;
	}

	let { class: className = '', compact = false }: Props = $props();
</script>

<div class={['grid gap-5', className]}>
	{#each backgroundTasksStore.tasks as task (task.id)}
		<ChatFormBackgroundTaskRow {compact} {task} />
	{:else}
		<p class="text-body-sm text-muted-foreground">{BACKGROUND_TASKS_EMPTY_LABEL}</p>
	{/each}
</div>
