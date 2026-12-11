<script lang="ts">
	import { DIVIDER_CLASS } from '@ggml-org/llama-ui/constants';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Label } from '@ggml-org/llama-ui/ui/label';
	import { Textarea } from '@ggml-org/llama-ui/ui/textarea';
	import {
		PROMPT_DESCRIPTION_MAX_LENGTH,
		PROMPT_DIALOG_HINT,
		PROMPT_NAME_MAX_LENGTH
	} from '#lib/constants/index.ts';
	import type { PromptDraft } from '#lib/stores/prompts.svelte.ts';
	import type { DatabasePrompt } from '#lib/types/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		open?: boolean;
		/** The prompt to edit; a new one is made without it. */
		prompt?: DatabasePrompt;
		/** Text a new prompt starts with, e.g. the system message it is saved from. */
		initialContent?: string;
		/** Whether the text can be edited here; a system message saved as is shows it read-only. */
		contentEditable?: boolean;
		onSave: (draft: PromptDraft) => void | Promise<void>;
	}

	let {
		contentEditable = true,
		initialContent = '',
		onSave,
		open = $bindable(false),
		prompt
	}: Props = $props();

	let name = $state('');
	let description = $state('');
	let content = $state('');
	let nameInput = $state<HTMLInputElement | null>(null);

	// fresh fields every time the dialog opens, the prompt's own when editing
	$effect.pre(() => {
		if (!open) return;

		untrack(() => {
			name = prompt?.name ?? '';
			description = prompt?.description ?? '';
			content = prompt?.content ?? initialContent;
		});
	});

	const canSave = $derived(name.trim().length > 0 && content.trim().length > 0);

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();

		if (!canSave) return;

		open = false;

		await onSave({ content, description, name });
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="md:w-[calc(100vw-4rem)]! md:max-w-168!"
		onOpenAutoFocus={(event) => {
			event.preventDefault();
			nameInput?.focus();
			nameInput?.select();
		}}
		variant="panel"
	>
		<Dialog.Header variant="bar">
			<Dialog.Title>
				{prompt ? 'Edit prompt' : contentEditable ? 'New prompt' : 'Add to library'}
			</Dialog.Title>
		</Dialog.Header>

		<form class="contents" onsubmit={handleSubmit}>
			<Dialog.Body class="space-y-5">
				{#if !prompt && !contentEditable}
					<Dialog.Description>
						Save this system message as a prompt, to use it in other chats.
					</Dialog.Description>
				{/if}

				<div class="grid gap-5 sm:grid-cols-2 sm:gap-4">
					<div class="flex flex-col gap-2">
						<Label class="text-label-sm" for="prompt-name">Name</Label>

						<Input
							bind:ref={nameInput}
							bind:value={name}
							autocomplete="off"
							id="prompt-name"
							maxlength={PROMPT_NAME_MAX_LENGTH}
							placeholder="e.g. Code reviewer"
						/>
					</div>

					<div class="flex flex-col gap-2">
						<Label class="text-label-sm" for="prompt-description">
							Description <span class="font-normal text-muted-foreground">(optional)</span>
						</Label>

						<Input
							bind:value={description}
							autocomplete="off"
							id="prompt-description"
							maxlength={PROMPT_DESCRIPTION_MAX_LENGTH}
							placeholder="What it is for"
						/>
					</div>
				</div>

				<div class="flex flex-col gap-2">
					<Label class="text-label-sm" for="prompt-content">Prompt</Label>

					{#if contentEditable}
						<Textarea
							bind:value={content}
							class="max-h-[50vh] min-h-56 resize-none"
							id="prompt-content"
							placeholder="Review this change for..."
						/>
					{:else}
						<div
							class="max-h-[50vh] overflow-y-auto rounded-md border border-border/30 bg-muted/50 matte-well p-3 text-body-sm whitespace-pre-wrap dark:border-border/20 dark:bg-muted/80"
							id="prompt-content"
						>
							{content}
						</div>
					{/if}
				</div>
			</Dialog.Body>

			<Dialog.Footer class="items-center border-t {DIVIDER_CLASS} px-4 py-3">
				<p class="mr-auto text-caption text-muted-foreground max-sm:hidden">{PROMPT_DIALOG_HINT}</p>

				<Button onclick={() => (open = false)} variant="outline">Cancel</Button>

				<Button disabled={!canSave} type="submit">
					{prompt ? 'Save' : 'Add to library'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
