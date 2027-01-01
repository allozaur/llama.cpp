<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Textarea } from '@ggml-org/llama-ui/ui/textarea';
	import { Check, ChevronLeft, ChevronRight, CircleHelp, Pencil } from '@lucide/svelte';
	import type { SessionQuestion } from '#lib/services/server-agent.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { toast } from 'svelte-sonner';
	let { request }: { request: SessionQuestion } = $props();
	let index = $state(0);
	let busy = $state(false);
	let choices = $state<Record<number, number>>({});
	let drafts = $state<Record<number, string>>({});
	const current = $derived(request.questions[index]);
	const writing = $derived(!current.options?.length || choices[index] === -1);
	const last = $derived(index === request.questions.length - 1);
	function answer(i: number) {
		const options = request.questions[i].options;

		return !options?.length || choices[i] === -1 ? drafts[i]?.trim() : options[choices[i]]?.label;
	}
	async function advance(skip = false) {
		if (busy) return;

		if (skip) {
			choices[index] = -2;
			drafts[index] = '';
		}

		if (!last) {
			index++;

			return;
		}

		busy = true;
		try {
			await serverSessions.answerQuestions(
				request.id,
				request.questions.map((_, i) => answer(i) || null)
			);
		} catch (e) {
			toast.error(String(e));
		} finally {
			busy = false;
		}
	}
</script>

<section aria-label="Needs your input" class="mx-auto mt-6 w-full max-w-3xl">
	<div
		class="mb-2 flex items-center gap-1.5 text-caption font-medium text-amber-700 dark:text-amber-400"
	>
		<CircleHelp class="size-4" />Needs your input
	</div>

	<fieldset
		class="min-w-0 max-w-[34rem] rounded-2xl border border-border bg-muted/50 p-2 text-body-sm"
		disabled={busy}
	>
		<div class="flex items-start gap-2 px-2 py-2">
			<p aria-live="polite" class="flex-1 font-medium wrap-anywhere">{current.question}</p>

			{#if request.questions.length > 1}
				<div class="flex items-center gap-1 text-caption text-muted-foreground">
					<Button
						aria-label="Previous question"
						disabled={!index}
						onclick={() => index--}
						size="icon-sm"
						variant="ghost"><ChevronLeft class="size-4" /></Button
					>
					{index + 1} / {request.questions.length}
					<Button
						aria-label="Next question"
						disabled={last || (!answer(index) && choices[index] !== -2)}
						onclick={() => index++}
						size="icon-sm"
						variant="ghost"><ChevronRight class="size-4" /></Button
					>
				</div>
			{/if}
		</div>

		{#each current.options ?? [] as option, i (i)}
			<button
				aria-pressed={choices[index] === i}
				class="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-muted aria-pressed:bg-foreground/10"
				onclick={() => (choices[index] = i)}
				type="button"
			>
				<span class="grid size-7 shrink-0 place-items-center rounded-lg bg-foreground/5 text-caption"
					>{String.fromCharCode(65 + i)}</span
				>

				<span class="min-w-0 flex-1 wrap-anywhere"
					>{option.label}
					{#if option.recommended}<span
							class="ml-1 inline-block rounded-full bg-blue-500/10 px-2 text-caption text-blue-700 dark:text-blue-300"
							>Recommended</span
						>{/if}

					{#if option.description}<span class="mt-1 block text-caption text-muted-foreground"
							>{option.description}</span
						>{/if}</span
				>

				{#if choices[index] === i}<Check class="size-4 shrink-0" />{/if}
			</button>
		{/each}

		{#if writing}
			<Textarea
				aria-label="Your answer"
				class="mt-2"
				oninput={(e) => (drafts[index] = e.currentTarget.value)}
				placeholder="Write your answer"
				value={drafts[index] ?? ''}
			/>
		{/if}

		<div class="mt-1 flex flex-wrap items-center justify-end gap-1">
			{#if !writing}<Button
					class="mr-auto"
					onclick={() => (choices[index] = -1)}
					size="sm"
					variant="ghost"><Pencil class="size-4" />Something else</Button
				>{/if}

			<Button onclick={() => advance(true)} size="sm" variant="ghost">Skip</Button>

			<Button disabled={!answer(index)} onclick={() => advance()} size="sm"
				>{last ? 'Submit' : 'Next'}</Button
			>
		</div>
	</fieldset>
</section>
