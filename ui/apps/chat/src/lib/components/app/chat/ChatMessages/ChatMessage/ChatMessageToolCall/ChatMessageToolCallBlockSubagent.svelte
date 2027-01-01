<script lang="ts">
	import ToolCallBlock from './ToolCallBlock.svelte';
	import { parsePartialJsonArgs } from '@ggml-org/llama-harness';
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Loader2, Maximize2 } from '@lucide/svelte';
	import { DialogSubagentChat, MarkdownContent } from '#lib/components/app/index.ts';
	import { AgenticSectionType, MessageRole, MessageType } from '#lib/enums/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import type { AgenticSection, DatabaseMessage } from '#lib/types/index.ts';

	interface Props {
		section: AgenticSection;
		open: boolean;
		isStreaming: boolean;
		isExecuting?: boolean;
		onToggle?: () => void;
	}

	let { isExecuting = false, isStreaming, onToggle, open, section }: Props = $props();

	let dialogOpen = $state(false);

	const parsedArgs = $derived.by(() => {
		const args = section.toolArgs ? parsePartialJsonArgs(section.toolArgs) : null;
		const rawType = typeof args?.type === 'string' ? args.type : undefined;
		const mode: 'explore' | 'general' | undefined =
			rawType === 'explore' || rawType === 'general' ? rawType : undefined;
		const description = typeof args?.description === 'string' ? args.description.trim() : '';
		const prompt = typeof args?.prompt === 'string' ? args.prompt.trim() : '';

		return { description, mode, prompt };
	});

	const transcript = $derived(serverSessions.subagentTranscript(section.toolCallId));

	const isPreResult = $derived(
		section.type === AgenticSectionType.TOOL_CALL_PENDING ||
			section.type === AgenticSectionType.TOOL_CALL_STREAMING
	);

	const isLive = $derived(
		Boolean(transcript?.running) || isExecuting || (isStreaming && isPreResult)
	);

	const needsPermission = $derived(
		Boolean(section.toolCallId && serverSessions.permission?.subagent_call_id === section.toolCallId)
	);

	const errorMessage = $derived.by(() => {
		if (isLive || !section.toolResult) return undefined;

		if (
			section.toolResult.startsWith('Error:') ||
			section.toolResult.startsWith('Subagent returned no complete answer:')
		) {
			return section.toolResult;
		}

		return undefined;
	});

	const finalAnswer = $derived(!isLive && !errorMessage ? section.toolResult : undefined);

	const dialogMessages = $derived.by((): DatabaseMessage[] => {
		if (transcript && transcript.messages.length > 0) return transcript.messages;

		const convId = `subagent-${section.toolCallId ?? 'call'}`;
		const rows: DatabaseMessage[] = [];

		if (parsedArgs.prompt) {
			rows.push({
				children: [],
				content: parsedArgs.prompt,
				convId,
				id: `${convId}-prompt`,
				parent: null,
				role: MessageRole.USER,
				timestamp: 1,
				type: MessageType.TEXT
			});
		}

		if (finalAnswer) {
			rows.push({
				children: [],
				content: finalAnswer,
				convId,
				id: `${convId}-answer`,
				parent: rows.at(-1)?.id ?? null,
				role: MessageRole.ASSISTANT,
				timestamp: 2,
				type: MessageType.TEXT
			});
		}

		return rows;
	});

	const toolCallCount = $derived.by(() => {
		let count = 0;

		for (const msg of dialogMessages) {
			if (msg.role !== MessageRole.ASSISTANT || !msg.toolCalls) continue;

			try {
				const parsed = JSON.parse(msg.toolCalls);

				if (Array.isArray(parsed)) count += parsed.length;
			} catch {
				// ignore partial tool calls
			}
		}

		return count;
	});

	const liveProgressTools = $derived.by(() => {
		if (!isLive || !section.toolResult) return [];

		return section.toolResult
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean);
	});

	const latestToolName = $derived.by(() => {
		if (!isLive) return undefined;

		for (let i = dialogMessages.length - 1; i >= 0; i--) {
			const msg = dialogMessages[i];

			if (msg.role === MessageRole.ASSISTANT && msg.toolCalls) {
				try {
					const parsed = JSON.parse(msg.toolCalls);
					const last = Array.isArray(parsed) ? parsed.at(-1) : null;

					if (last?.function?.name) return String(last.function.name);
				} catch {
					// ignore
				}
			}
		}

		return liveProgressTools.at(-1);
	});

	const taskTitle = $derived.by(() => {
		if (parsedArgs.description) return parsedArgs.description;

		if (!parsedArgs.prompt) return '';

		const oneLine = parsedArgs.prompt.replace(/\s+/g, ' ');

		return oneLine.length > 72 ? `${oneLine.slice(0, 72)}...` : oneLine;
	});

	const modeLabel = $derived(
		parsedArgs.mode === 'explore' ? 'Explore' : parsedArgs.mode === 'general' ? 'General' : ''
	);

	const meta = $derived({ errorMessage });

	function openDialog(event: MouseEvent) {
		event.stopPropagation();
		dialogOpen = true;
	}
</script>

<ToolCallBlock
	emptyResultIsInterrupted
	extraLiveStreaming={isLive}
	{isStreaming}
	{meta}
	{onToggle}
	{open}
	{section}
>
	{#snippet titleSnippet()}
		<span class="inline-flex min-w-0 items-center gap-1.5">
			<span class="shrink-0">
				{isLive ? 'Running' : 'Ran'}
				{parsedArgs.mode ? `${parsedArgs.mode} subagent` : 'subagent'}
			</span>

			{#if taskTitle}
				<span class="truncate text-muted-foreground">{taskTitle}</span>
			{/if}

			{#if needsPermission}
				<Badge class="shrink-0 text-caption font-normal" variant="outline">
					Needs permission
				</Badge>
			{:else if toolCallCount > 0}
				<span class="shrink-0 text-caption text-muted-foreground">
					· {toolCallCount}
					{toolCallCount === 1 ? 'step' : 'steps'}
				</span>
			{/if}
		</span>
	{/snippet}

	{#snippet children()}
		<div class="flex flex-col gap-3 p-3">
			<div class="flex items-start justify-between gap-3">
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					<div class="flex flex-wrap items-center gap-2">
						{#if modeLabel}
							<Badge class="text-caption font-normal" variant="secondary">{modeLabel}</Badge>
						{/if}

						{#if needsPermission}
							<span class="text-caption text-foreground">Waiting for tool permission</span>
						{:else if isLive}
							<span class="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
								<Loader2 class="size-3 animate-spin" />
								{latestToolName ? `Using ${latestToolName}...` : 'Working...'}
							</span>
						{:else if toolCallCount > 0}
							<span class="text-caption text-muted-foreground">
								{toolCallCount}
								{toolCallCount === 1 ? 'tool call' : 'tool calls'}
							</span>
						{/if}
					</div>

					{#if parsedArgs.prompt}
						<p class="line-clamp-3 text-body-sm text-muted-foreground">{parsedArgs.prompt}</p>
					{/if}
				</div>

				<Button class="shrink-0" onclick={openDialog} size="sm" variant="secondary">
					<Maximize2 class="size-3.5" />
					View chat
				</Button>
			</div>

			{#if errorMessage}
				<div
					class="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-body-sm text-destructive"
				>
					{errorMessage}
				</div>
			{:else if finalAnswer}
				<div
					class="max-h-48 overflow-y-auto rounded-lg border border-border/50 bg-background/60 px-3 py-2 text-body-sm"
				>
					<MarkdownContent content={finalAnswer} />
				</div>
			{/if}
		</div>
	{/snippet}
</ToolCallBlock>

<DialogSubagentChat
	bind:open={dialogOpen}
	{errorMessage}
	{finalAnswer}
	messages={dialogMessages}
	mode={parsedArgs.mode}
	prompt={parsedArgs.prompt}
	running={isLive}
	subagentSessionId={transcript?.sessionId}
	title={taskTitle || 'Subagent'}
	toolCallId={section.toolCallId}
/>
