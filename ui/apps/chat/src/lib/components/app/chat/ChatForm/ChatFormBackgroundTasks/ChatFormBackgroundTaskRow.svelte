<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { PanelsTopLeft, Square, SquareTerminal } from '@lucide/svelte';
	import { CollapsibleTerminalBlock, ShellPromptLine } from '#lib/components/app/index.ts';
	import {
		BACKGROUND_TASK_NO_OUTPUT_LABEL,
		BACKGROUND_TASK_SKIPPED_LABEL,
		BACKGROUND_TASK_STOP_ARIA_LABEL,
		BACKGROUND_TASK_STOP_LABEL,
		MS_PER_SECOND,
		TOOL_RUNTIME_SCROLL_AT_BOTTOM_THRESHOLD_PX
	} from '#lib/constants/index.ts';
	import { backgroundTasksStore, chatCanvasStore } from '#lib/stores/index.ts';
	import type { BackgroundTask } from '#lib/types/index.ts';
	import { formatRelativeTime } from '#lib/utils/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		canvas?: boolean;
		compact?: boolean;
		task: BackgroundTask;
	}

	let { canvas = false, compact = false, task }: Props = $props();

	const taskId = $derived(task.id);
	const title = $derived(task.description || task.command);
	const log = $derived(backgroundTasksStore.log(taskId));

	let open = $state(false);
	const running = $derived(
		!canvas || backgroundTasksStore.tasks.some((item) => item.id === taskId)
	);
	const watching = $derived((canvas || open) && running);

	function openCanvas() {
		backgroundTasksStore.dialogOpen = false;
		chatCanvasStore.openTask(task);
	}

	let stopping = $state(false);
	let logEl: HTMLPreElement | undefined = $state();
	// the output follows its end as it grows, until the user scrolls up to read
	let pinned = true;

	$effect(() => {
		if (!watching) return;

		pinned = true;
		const id = taskId;

		return untrack(() => backgroundTasksStore.watchOutput(id));
	});

	$effect(() => {
		const el = logEl;

		if (!el || !watching) return;

		void log.text;
		const frame = requestAnimationFrame(() => {
			if (pinned) el.scrollTop = el.scrollHeight;
		});

		return () => cancelAnimationFrame(frame);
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

{#snippet stopButton()}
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
{/snippet}

{#snippet output()}
	<div class={['flex min-w-0 flex-col gap-2', canvas && 'min-h-0 flex-1']}>
		<div class="font-mono text-caption text-muted-foreground">
			task {task.id} · started
			{formatRelativeTime(task.started_at * MS_PER_SECOND)}
		</div>

		{#if log.skipped > 0}
			<div class="font-mono text-caption text-muted-foreground">
				{BACKGROUND_TASK_SKIPPED_LABEL(log.skipped)}
			</div>
		{/if}

		<pre
			bind:this={logEl}
			class={[
				'min-w-0 overflow-auto font-mono text-caption leading-relaxed whitespace-pre-wrap wrap-anywhere',
				canvas ? 'min-h-0 flex-1 overscroll-contain' : 'max-h-80'
			]}
			onscroll={handleScroll}>{log.text || BACKGROUND_TASK_NO_OUTPUT_LABEL}</pre>
	</div>
{/snippet}

<div
	class={['min-w-0 gap-2', canvas ? 'flex h-full flex-col' : 'grid']}
	data-background-task={task.id}
>
	{#if canvas}
		<div class="flex min-w-0 items-start gap-2">
			<div class="min-w-0 flex-1 wrap-anywhere">
				<ShellPromptLine command={task.command} cwd={task.cwd} />
			</div>

			{#if running}
				{@render stopButton()}
			{:else}
				<span class="text-caption text-muted-foreground">Ended</span>
			{/if}
		</div>

		{@render output()}
	{:else if compact}
		<div class="flex min-w-0 items-center gap-2">
			<button
				class="-ml-2 flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-body-sm hover:bg-accent"
				onclick={openCanvas}
				{title}
				type="button"
			>
				<SquareTerminal class="size-icon-sm shrink-0 text-muted-foreground" />

				<span class="truncate">{title}</span>
			</button>

			{@render stopButton()}
		</div>
	{:else}
		<div class="flex items-center gap-2">
			<span class="min-w-0 flex-1 truncate text-body-sm font-medium">{title}</span>

			<Button
				aria-label="Open in canvas"
				onclick={openCanvas}
				size="icon-sm"
				title="Open in canvas"
				variant="ghost"
			>
				<PanelsTopLeft class="size-icon-sm" />
			</Button>

			{@render stopButton()}
		</div>

		<CollapsibleTerminalBlock bind:open>
			{#snippet titleSnippet()}
				<ShellPromptLine command={task.command} cwd={task.cwd} singleLine />
			{/snippet}

			{@render output()}
		</CollapsibleTerminalBlock>
	{/if}
</div>
