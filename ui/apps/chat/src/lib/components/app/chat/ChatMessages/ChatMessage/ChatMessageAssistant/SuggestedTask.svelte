<script lang="ts">
	import SessionPreview from './SessionPreview.svelte';
	import SessionToolCard from './SessionToolCard.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Textarea } from '@ggml-org/llama-ui/ui/textarea';
	import { ChevronRight, ListTodo, X } from '@lucide/svelte';
	import { STORAGE_APP_NAME } from '#lib/constants/storage.constants.ts';
	import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { CONTEXT_SEPARATOR, type SuggestedTask } from '#lib/utils/suggested-tasks.ts';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	let { session, task }: { task: SuggestedTask; session: string } = $props();
	const key = untrack(() => STORAGE_APP_NAME + '.suggestion.' + session + '.' + task.id);
	let title = $state(untrack(() => task.title));
	let prompt = $state(untrack(() => task.prompt));
	let context = $state(untrack(() => task.context ?? ''));
	const children = $derived(
		serverSessions.conversations.filter(
			(c) => c.parentSessionId === session && c.parentMessageId === task.id
		)
	);
	let editing = $state(false);
	let busy = $state(false);
	let hidden = $state(wasHandled());
	const disabled = $derived(busy || !title.trim() || !prompt.trim());

	function wasHandled() {
		try {
			return localStorage.getItem(key) === '1';
		} catch {
			return false;
		}
	}

	function dismiss() {
		hidden = true;
		try {
			localStorage.setItem(key, '1');
		} catch {
			// The card still closes when storage is disabled.
		}
	}

	async function run(child: boolean) {
		if (disabled) return;

		busy = true;
		try {
			const content = prompt.trim() + (context.trim() ? CONTEXT_SEPARATOR + context.trim() : '');

			await conversationsStore.runSuggestedTask(session, title.trim(), content, child, task.id);
			dismiss();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		} finally {
			busy = false;
		}
	}
</script>

{#each children as child (child.id)}
	<SessionPreview {child} />
{:else}
	{#if !hidden}
		<SessionToolCard icon={ListTodo} label="Suggested task">
			{#snippet action()}
				<Button
					aria-label="Dismiss suggested task"
					class="-mr-2 text-muted-foreground"
					disabled={busy}
					onclick={dismiss}
					size="icon-sm"
					variant="ghost"><X class="size-4" /></Button
				>
			{/snippet}

			{#if editing}
				<div class="space-y-3 p-4">
					<Input bind:value={title} aria-label="Task title" disabled={busy} />

					<Textarea
						bind:value={prompt}
						aria-label="Task instructions"
						class="min-h-28"
						disabled={busy}
					/>

					<Textarea
						bind:value={context}
						aria-label="Task context"
						disabled={busy}
						placeholder="Optional context"
					/>
				</div>
			{:else}
				<div class="space-y-1 p-4 wrap-anywhere">
					<p class="text-body font-semibold">{title}</p>

					<p class="line-clamp-3 leading-relaxed whitespace-pre-wrap text-foreground/80">
						{prompt}
					</p>

					{#if context}
						<details class="group/context pt-2">
							<summary
								class="flex w-fit cursor-pointer items-center gap-1 text-muted-foreground hover:text-foreground"
								>Context <ChevronRight class="size-4 group-open/context:rotate-90" /></summary
							>

							<p class="mt-2 leading-relaxed whitespace-pre-wrap text-foreground/80">{context}</p>
						</details>
					{/if}
				</div>
			{/if}

			<div class="flex flex-wrap items-center justify-end gap-1 px-4 py-3 max-[360px]:gap-0">
				<Button
					aria-expanded={editing}
					class="-ml-2 mr-auto px-2"
					disabled={busy}
					onclick={() => (editing = !editing)}
					size="sm"
					variant="ghost">{editing ? 'Done' : 'Options'}</Button
				>

				<Button
					class="max-[360px]:px-2"
					{disabled}
					onclick={() => run(false)}
					size="sm"
					variant="ghost">Do it here</Button
				>

				<Button class="max-[360px]:px-2" {disabled} onclick={() => run(true)} size="sm"
					>{busy ? 'Starting...' : 'Start session'}</Button
				>
			</div>
		</SessionToolCard>
	{/if}
{/each}
