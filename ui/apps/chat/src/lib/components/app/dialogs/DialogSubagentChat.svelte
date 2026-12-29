<script lang="ts">
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { ArrowUpRight, Bot, Check, Copy, CornerDownRight, Loader2 } from '@lucide/svelte';
	import {
		ChatMessageActionCardPermissionRequest,
		ChatMessageAgentTrace,
		ChatMessageAssistantProcessingInfo,
		ChatMessageAssistantResponse
	} from '#lib/components/app/chat/index.ts';
	import { MessageRole, type ToolPermissionDecision } from '#lib/enums/index.ts';
	import { createStickToBottom } from '#lib/hooks/use-stick-to-bottom.svelte.ts';
	import { agenticStore, conversationsStore, toolsStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import type { DatabaseMessage } from '#lib/types/index.ts';
	import { copyToClipboard, hasAgenticContent } from '#lib/utils/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		title: string;
		mode?: 'explore' | 'general';
		prompt: string;
		messages: DatabaseMessage[];
		running: boolean;
		errorMessage?: string;
		finalAnswer?: string;
		subagentSessionId?: string;
		toolCallId?: string;
	}

	let {
		errorMessage,
		finalAnswer,
		messages,
		mode,
		onOpenChange,
		open = $bindable(false),
		prompt,
		running,
		subagentSessionId,
		title,
		toolCallId
	}: Props = $props();

	let bodyEl = $state<HTMLDivElement | null>(null);
	let contentEl = $state<HTMLDivElement | null>(null);
	let stickPin = $state<HTMLDivElement | null>(null);
	let copied = $state(false);
	let promoting = $state(false);

	const stick = createStickToBottom();

	interface DisplayEntry {
		isLastAssistantMessage: boolean;
		message: DatabaseMessage;
		toolMessages: DatabaseMessage[];
	}

	const displayEntries = $derived.by((): DisplayEntry[] => {
		const result: DisplayEntry[] = [];

		for (let i = 0; i < messages.length; i++) {
			const msg = messages[i];

			if (msg.role === MessageRole.TOOL || msg.role === MessageRole.SYSTEM) continue;

			const toolMessages: DatabaseMessage[] = [];

			if (msg.role === MessageRole.ASSISTANT && hasAgenticContent(msg)) {
				let j = i + 1;

				while (j < messages.length) {
					const next = messages[j];

					if (next.role === MessageRole.TOOL || next.role === MessageRole.ASSISTANT) {
						toolMessages.push(next);
						j++;
					} else {
						break;
					}
				}

				i = j - 1;
			} else if (msg.role === MessageRole.ASSISTANT) {
				let j = i + 1;

				while (j < messages.length && messages[j].role === MessageRole.TOOL) {
					toolMessages.push(messages[j]);
					j++;
				}
			}

			result.push({
				isLastAssistantMessage: false,
				message: msg,
				toolMessages
			});
		}

		for (let i = result.length - 1; i >= 0; i--) {
			if (result[i].message.role === MessageRole.ASSISTANT) {
				result[i].isLastAssistantMessage = true;

				break;
			}
		}

		return result;
	});

	const hasAssistantEntry = $derived(
		displayEntries.some((entry) => entry.message.role === MessageRole.ASSISTANT)
	);

	const subagentConvId = $derived(toolCallId ? `subagent-${toolCallId}` : null);
	const pendingPermission = $derived(
		running && subagentConvId ? agenticStore.getPendingPermissionRequest(subagentConvId) : null
	);
	const siblingPermission = $derived.by(() => {
		if (!running || pendingPermission) return null;

		const perm = serverSessions.permission;
		const call = perm?.tool_call;

		if (!call || !perm?.subagent_call_id || perm.subagent_call_id === toolCallId) return null;

		return {
			serverLabel: toolsStore.getToolServerLabel(call.function.name),
			subagentCallId: perm.subagent_call_id,
			toolCallId: call.id,
			toolName: call.function.name
		};
	});
	const activePermission = $derived(pendingPermission ?? siblingPermission);
	const pendingCommand = $derived.by(() => {
		const rawArgs = serverSessions.permission?.tool_call.function.arguments;

		if (!activePermission || !rawArgs) return undefined;

		try {
			const parsed = JSON.parse(rawArgs);

			return typeof parsed?.command === 'string' ? parsed.command : undefined;
		} catch {
			return undefined;
		}
	});
	// ChatMessageAgentTrace renders its own permission card when the last assistant entry is a trace;
	// render the fallback card directly here if no trace is rendering it or if a sibling subagent is waiting.
	const lastAssistantIsTrace = $derived.by(() => {
		const last = displayEntries.findLast((entry) => entry.message.role === MessageRole.ASSISTANT);

		return last ? hasAgenticContent(last.message, last.toolMessages) : false;
	});

	function handlePermission(decision: ToolPermissionDecision) {
		const targetConvId = pendingPermission
			? subagentConvId
			: siblingPermission
				? `subagent-${siblingPermission.subagentCallId}`
				: null;

		if (targetConvId) agenticStore.resolvePermission(targetConvId, decision);
	}

	const toolCallCount = $derived.by(() => {
		let count = 0;

		for (const msg of messages) {
			if (msg.role !== MessageRole.ASSISTANT || !msg.toolCalls) continue;

			try {
				const parsed = JSON.parse(msg.toolCalls);

				if (Array.isArray(parsed)) count += parsed.length;
			} catch {
				// ignore malformed partial tool calls
			}
		}

		return count;
	});

	const modeLabel = $derived(mode === 'explore' ? 'Explore' : mode === 'general' ? 'General' : '');

	$effect(() => {
		if (!open || !bodyEl || !contentEl) return;

		stick.attach(bodyEl, contentEl, stickPin ?? undefined);
		// Scrolling up releases the pin and must not run this opening effect again.
		untrack(() => stick.scrollToBottom());

		return () => stick.detach();
	});

	function handleOpenChange(value: boolean) {
		open = value;
		onOpenChange?.(value);
	}

	async function handlePromote(targetMode: 'subsession' | 'session') {
		if (!subagentSessionId || promoting) return;

		promoting = true;
		try {
			const ok = await conversationsStore.promoteSubagent(subagentSessionId, targetMode);

			if (ok) handleOpenChange(false);
		} finally {
			promoting = false;
		}
	}

	async function handleCopyAnswer() {
		if (!finalAnswer) return;

		await copyToClipboard(finalAnswer, 'Subagent answer copied');
		copied = true;
		setTimeout(() => {
			copied = false;
		}, 1500);
	}
</script>

<Dialog.Root onOpenChange={handleOpenChange} {open}>
	<Dialog.Content
		class="max-h-[min(88dvh,54rem)] w-[calc(100vw-2rem)]! max-w-4xl! backdrop-filter-none! md:h-[min(84dvh,50rem)]! md:w-[calc(100vw-4rem)]!"
		variant="panel"
	>
		<div
			aria-hidden="true"
			class="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] backdrop-blur-(--blur-surface) backdrop-saturate-150"
		></div>

		<Dialog.Header variant="bar">
			<div class="flex min-w-0 flex-1 items-center gap-2">
				<Bot class="size-4 shrink-0 text-muted-foreground" />

				<Dialog.Title class="truncate">{title || 'Subagent'}</Dialog.Title>

				{#if modeLabel}
					<Badge class="shrink-0 text-caption font-normal" variant="secondary">
						{modeLabel}
					</Badge>
				{/if}

				{#if pendingPermission}
					<Badge class="shrink-0 text-caption font-normal" variant="outline">
						Needs permission
					</Badge>
				{:else if running}
					<span class="inline-flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
						<Loader2 class="size-3.5 animate-spin" />
						Running
					</span>
				{:else if errorMessage}
					<Badge class="shrink-0 text-caption font-normal" variant="destructive">Failed</Badge>
				{:else if toolCallCount > 0}
					<span class="shrink-0 text-caption text-muted-foreground">
						{toolCallCount}
						{toolCallCount === 1 ? 'tool call' : 'tool calls'}
					</span>
				{/if}
			</div>
		</Dialog.Header>

		<Dialog.Body bind:ref={bodyEl} class="px-4 py-6 md:px-8" onscroll={() => stick.handleScroll()}>
			<div bind:this={contentEl} class="mx-auto flex w-full max-w-3xl flex-col gap-6">
				{#if displayEntries.length === 0 && prompt}
					<div class="flex justify-end">
						<div
							class="max-w-4/5 rounded-3xl bg-muted px-4 py-2 text-body whitespace-pre-wrap text-foreground"
						>
							{prompt}
						</div>
					</div>
				{:else}
					{#each displayEntries as { isLastAssistantMessage, message, toolMessages } (message.id)}
						{#if message.role === MessageRole.USER}
							<div class="flex justify-end">
								<div
									class="max-w-4/5 rounded-3xl bg-muted px-4 py-2 text-body whitespace-pre-wrap text-foreground"
								>
									{message.content}
								</div>
							</div>
						{:else if message.role === MessageRole.ASSISTANT}
							{@const isTrace = hasAgenticContent(message, toolMessages)}
							{@const statusText = running && isLastAssistantMessage ? 'Processing...' : null}

							<div class="text-md w-full leading-7.5">
								{#if isTrace}
									<ChatMessageAgentTrace
										{isLastAssistantMessage}
										isStreaming={running}
										{message}
										{statusText}
										{toolMessages}
									/>
								{:else}
									<ChatMessageAssistantResponse
										{isLastAssistantMessage}
										isStreaming={running}
										{message}
										{statusText}
									/>
								{/if}
							</div>
						{/if}
					{/each}
				{/if}

				{#if (pendingPermission && !lastAssistantIsTrace) || siblingPermission}
					<div class="flex flex-col gap-2">
						{#if siblingPermission}
							<p class="text-caption text-muted-foreground">
								Another parallel subagent is waiting for tool permission:
							</p>
						{/if}

						<ChatMessageActionCardPermissionRequest
							command={pendingCommand}
							onDecision={handlePermission}
							serverLabel={activePermission?.serverLabel ?? ''}
							toolName={activePermission?.toolName ?? ''}
						/>
					</div>
				{/if}

				{#if running && !hasAssistantEntry}
					<ChatMessageAssistantProcessingInfo text="Processing..." />
				{/if}

				{#if errorMessage && !running}
					<div
						class="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-body-sm text-destructive"
					>
						{errorMessage}
					</div>
				{/if}

				<div bind:this={stickPin} aria-hidden="true" class="stick-to-bottom-pin"></div>
			</div>
		</Dialog.Body>

		<div
			class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-2.5 text-caption text-muted-foreground"
		>
			<span>
				{#if running}
					Hidden sub-session running
				{:else}
					Hidden sub-session{toolCallCount > 0
						? ` · ${toolCallCount} ${toolCallCount === 1 ? 'tool call' : 'tool calls'}`
						: ''}
				{/if}
			</span>

			<div class="flex flex-wrap items-center gap-1.5">
				{#if subagentSessionId && !running}
					<Button
						disabled={promoting}
						onclick={() => void handlePromote('subsession')}
						size="sm"
						variant="secondary"
					>
						<CornerDownRight class="size-3.5" />
						Open as sub-session
					</Button>

					<Button
						disabled={promoting}
						onclick={() => void handlePromote('session')}
						size="sm"
						variant="ghost"
					>
						<ArrowUpRight class="size-3.5" />
						Promote to session
					</Button>
				{/if}

				{#if finalAnswer && !running}
					<Button onclick={handleCopyAnswer} size="sm" variant="ghost">
						{#if copied}
							<Check class="size-3.5" />
							Copied
						{:else}
							<Copy class="size-3.5" />
							Copy answer
						{/if}
					</Button>
				{/if}
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
