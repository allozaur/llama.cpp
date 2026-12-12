<script lang="ts">
	// The card under a reply's tool calls while a shell command is still running: the same card
	// that asks for a permission, asking this time whether the command should go on as a
	// background task. It shows the command's terminal as it prints, so the choice does not
	// depend on the call's row being open, or on its group being unfolded.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { SquareTerminal } from '@lucide/svelte';
	import { ChatMessageActionCard } from '#lib/chat/components/app/chat/index.ts';
	import { CollapsibleTerminalBlock, ShellPromptLine } from '#lib/chat/components/app/index.ts';
	import {
		BACKGROUND_TASK_DETACH_LABEL,
		BACKGROUND_TASK_DETACH_TITLE,
		BACKGROUND_TASK_KEEP_WAITING_LABEL,
		BACKGROUND_TASK_NO_OUTPUT_LABEL,
		BACKGROUND_TASK_OFFER_MESSAGE,
		TOOL_RUNTIME_SCROLL_AT_BOTTOM_THRESHOLD_PX
	} from '#lib/chat/constants/index.ts';

	interface Props {
		command: string;
		cwd?: string;
		/** The call is on its way to the background: the answer is being waited for. */
		isMoving?: boolean;
		/** Leave the command attached to its call, and the card away for this call. */
		onKeepWaiting: () => void;
		onMoveToBackground: () => void;
		/** What the command has printed so far. */
		output: string;
	}

	let {
		command,
		cwd,
		isMoving = false,
		onKeepWaiting,
		onMoveToBackground,
		output
	}: Props = $props();

	let open = $state(true);
	let logEl: HTMLPreElement | undefined = $state();
	// the output follows its end as it grows, until the user scrolls up to read
	let pinned = true;

	$effect(() => {
		void output;

		if (!pinned) return;

		requestAnimationFrame(() => {
			if (logEl) logEl.scrollTop = logEl.scrollHeight;
		});
	});

	function handleScroll(): void {
		if (!logEl) return;

		pinned =
			logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight <=
			TOOL_RUNTIME_SCROLL_AT_BOTTOM_THRESHOLD_PX;
	}
</script>

<ChatMessageActionCard icon={SquareTerminal}>
	{#snippet message()}
		{BACKGROUND_TASK_OFFER_MESSAGE}
	{/snippet}

	{#snippet detail()}
		<CollapsibleTerminalBlock bind:open class="mb-3">
			{#snippet titleSnippet()}
				<ShellPromptLine {command} {cwd} singleLine />
			{/snippet}

			<pre
				bind:this={logEl}
				class="max-h-40 overflow-auto font-mono text-caption leading-relaxed whitespace-pre-wrap"
				onscroll={handleScroll}>{output || BACKGROUND_TASK_NO_OUTPUT_LABEL}</pre>
		</CollapsibleTerminalBlock>
	{/snippet}

	{#snippet actions()}
		<Button
			data-detach-command
			disabled={isMoving}
			onclick={onMoveToBackground}
			size="sm"
			title={BACKGROUND_TASK_DETACH_TITLE}
			variant="outline"
		>
			{BACKGROUND_TASK_DETACH_LABEL}
		</Button>

		<Button disabled={isMoving} onclick={onKeepWaiting} size="sm" variant="ghost">
			{BACKGROUND_TASK_KEEP_WAITING_LABEL}
		</Button>
	{/snippet}
</ChatMessageActionCard>
