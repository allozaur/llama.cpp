<script lang="ts">
	// One background task in the dialog: its description and a Stop action, above the same
	// terminal block as a shell tool call, collapsed, with what the task printed inside.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Square } from '@lucide/svelte';
	import { CollapsibleTerminalBlock, ShellPromptLine } from '#lib/chat/components/app/index.ts';
	import {
		BACKGROUND_TASK_NO_OUTPUT_LABEL,
		BACKGROUND_TASK_SKIPPED_LABEL,
		BACKGROUND_TASK_STOP_ARIA_LABEL,
		BACKGROUND_TASK_STOP_LABEL,
		MS_PER_SECOND,
		TOOL_RUNTIME_SCROLL_AT_BOTTOM_THRESHOLD_PX
	} from '#lib/chat/constants/index.ts';
	import { backgroundTasksStore, toolsStore } from '#lib/chat/stores/index.ts';
	import type { BackgroundTask } from '#lib/chat/types/index.ts';
	import { abbreviateHome, formatRelativeTime } from '#lib/chat/utils/index.ts';

	interface Props {
		/** A narrow list (the side panel): the title keeps its room for the command. */
		compact?: boolean;
		task: BackgroundTask;
	}

	let { compact = false, task }: Props = $props();

	const log = $derived(backgroundTasksStore.log(task.id));

	let open = $state(false);
	let stopping = $state(false);
	let logEl: HTMLPreElement | undefined = $state();
	// the output follows its end as it grows, until the user scrolls up to read
	let pinned = true;

	// the output is read only while the block is open: the store reads what is new each time the
	// server says the task printed
	$effect(() => {
		if (!open) return;

		return backgroundTasksStore.watchOutput(task.id);
	});

	$effect(() => {
		void log.text;

		if (!pinned) return;

		requestAnimationFrame(() => {
			if (logEl) logEl.scrollTop = logEl.scrollHeight;
		});
	});

	function handleScroll() {
		if (!logEl) return;

		pinned =
			logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight <=
			TOOL_RUNTIME_SCROLL_AT_BOTTOM_THRESHOLD_PX;
	}

	async function stop(event: MouseEvent) {
		event.stopPropagation();
		stopping = true;

		try {
			await backgroundTasksStore.stop(task.id);
		} finally {
			stopping = false;
		}
	}
</script>

<div class="grid gap-2" data-background-task={task.id}>
	<div class="flex items-center gap-2">
		<span class="min-w-0 flex-1 truncate text-body-sm font-medium">
			{task.description || task.command}
		</span>

		<!-- the stop sign alone, filled: the row's one action needs no word beside it -->
		<Button
			aria-label={BACKGROUND_TASK_STOP_ARIA_LABEL}
			class="size-6 shrink-0 rounded-md"
			disabled={stopping}
			onclick={stop}
			size="icon-sm"
			title={BACKGROUND_TASK_STOP_LABEL}
			variant="danger-ghost"
		>
			<Square class="size-icon-sm fill-current" />
		</Button>
	</div>

	<CollapsibleTerminalBlock bind:open>
		{#snippet titleSnippet()}
			<!-- a narrow title would spend itself on the folder: it moves into the block -->
			<ShellPromptLine command={task.command} cwd={compact ? undefined : task.cwd} singleLine />
		{/snippet}

		<div class="grid gap-2">
			<div class="font-mono text-caption text-muted-foreground">
				task {task.id} · started
				{formatRelativeTime(task.started_at * MS_PER_SECOND)}
			</div>

			{#if compact}
				<div class="truncate font-mono text-caption text-muted-foreground" title={task.cwd}>
					{abbreviateHome(task.cwd, toolsStore.serverHome)}
				</div>
			{/if}

			{#if log.skipped > 0}
				<div class="font-mono text-caption text-muted-foreground">
					{BACKGROUND_TASK_SKIPPED_LABEL(log.skipped)}
				</div>
			{/if}

			<pre
				bind:this={logEl}
				class="max-h-80 overflow-auto font-mono text-caption leading-relaxed whitespace-pre-wrap"
				onscroll={handleScroll}>{log.text || BACKGROUND_TASK_NO_OUTPUT_LABEL}</pre>
		</div>
	</CollapsibleTerminalBlock>
</div>
