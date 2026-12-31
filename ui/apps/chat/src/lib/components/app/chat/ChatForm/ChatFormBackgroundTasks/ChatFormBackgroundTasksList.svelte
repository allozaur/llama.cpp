<script lang="ts">
	import ChatFormBackgroundTaskRow from '#lib/components/app/chat/ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTaskRow.svelte';
	import { BACKGROUND_TASKS_EMPTY_LABEL } from '#lib/constants/index.ts';
	import { backgroundTasksStore } from '#lib/stores/index.ts';

	interface Props {
		class?: string;
		/** Narrow layout for the side panel. */
		compact?: boolean;
	}

	let { class: className = '', compact = false }: Props = $props();
</script>

<div class={['grid min-w-0', compact ? 'gap-1' : 'gap-5', className]}>
	{#each backgroundTasksStore.tasks as task (task.id)}
		<ChatFormBackgroundTaskRow {compact} {task} />
	{:else}
		<p class="text-body-sm text-muted-foreground">{BACKGROUND_TASKS_EMPTY_LABEL}</p>
	{/each}
</div>
