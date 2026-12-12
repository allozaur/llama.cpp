<script lang="ts">
	import { DIVIDER_CLASS } from '@ggml-org/llama-ui/constants';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Label } from '@ggml-org/llama-ui/ui/label';
	import * as ToggleGroup from '@ggml-org/llama-ui/ui/toggle-group';
	import { MarkdownEditor } from '#lib/chat/components/app/index.ts';
	import {
		PROMPT_CONTENT_PLACEHOLDER,
		PROMPT_DESCRIPTION_MAX_LENGTH,
		PROMPT_DIALOG_HINT,
		PROMPT_EDITOR_VIEWS,
		PROMPT_NAME_MAX_LENGTH
	} from '#lib/chat/constants/index.ts';
	import { PromptEditorView } from '#lib/chat/enums/index.ts';
	import type { PromptDraft } from '#lib/chat/stores/prompts.svelte.ts';
	import type { DatabasePrompt } from '#lib/chat/types/index.ts';
	import { parsePromptFile, serializePromptFile } from '#lib/chat/utils/index.ts';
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

	/** The box of an editor, the same as a text field's. */
	const EDITOR_FIELD_CLASS =
		'max-h-[50vh] min-h-56 cursor-text overflow-y-auto rounded-md border border-(--line-field) bg-(--field-background) matte-well px-3 py-2 text-body-sm transition-[color,box-shadow] focus-within:border-(--line-focus) focus-within:ring-3 focus-within:ring-ring/50';

	let name = $state('');
	let description = $state('');
	let content = $state('');
	/** Other lines of the prompt file's frontmatter, which only the markdown view shows. */
	let frontmatter = $state<string | undefined>(undefined);
	let view = $state<PromptEditorView>(PromptEditorView.FIELDS);
	/** The prompt as its markdown file, while that view is open. */
	let source = $state('');
	let nameInput = $state<HTMLInputElement | null>(null);

	// fresh fields every time the dialog opens, the prompt's own when editing
	$effect.pre(() => {
		if (!open) return;

		untrack(() => {
			name = prompt?.name ?? '';
			description = prompt?.description ?? '';
			content = prompt?.content ?? initialContent;
			frontmatter = prompt?.frontmatter;
			view = PromptEditorView.FIELDS;
		});
	});

	/** What the dialog holds, whichever view it was written in. */
	const draft = $derived<PromptDraft>(
		view === PromptEditorView.MARKDOWN
			? parsePromptFile(source)
			: { content, description, frontmatter, name }
	);
	const canSave = $derived(draft.name.trim().length > 0 && draft.content.trim().length > 0);

	function show(next: PromptEditorView) {
		if (next === view) return;

		if (next === PromptEditorView.MARKDOWN) {
			source = serializePromptFile({ content, description, frontmatter, name });
		} else {
			({ content, frontmatter, name } = draft);
			description = draft.description ?? '';
		}

		view = next;
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();

		if (!canSave) return;

		open = false;

		await onSave(draft);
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

			{#if contentEditable}
				<ToggleGroup.Root
					class="ml-auto"
					onValueChange={(value) => value && show(value as PromptEditorView)}
					size="sm"
					type="single"
					value={view}
				>
					{#each PROMPT_EDITOR_VIEWS as option (option.value)}
						<ToggleGroup.Item value={option.value}>{option.label}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			{/if}
		</Dialog.Header>

		<form class="contents" onsubmit={handleSubmit}>
			<Dialog.Body class="space-y-5">
				{#if !prompt && !contentEditable}
					<Dialog.Description>
						Save this system message as a prompt, to use it in other chats.
					</Dialog.Description>
				{/if}

				{#if view === PromptEditorView.MARKDOWN}
					<!-- the file the prompt is kept in: its frontmatter, then its text -->
					<div class="{EDITOR_FIELD_CLASS} min-h-80 font-mono">
						<MarkdownEditor
							ariaLabel="Prompt file"
							livePreview={false}
							onChange={(value) => (source = value)}
							sourceHighlight
							value={source}
						/>
					</div>
				{:else}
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
							<!-- the text as it will read: markdown rendered as it is written -->
							<div class={EDITOR_FIELD_CLASS} id="prompt-content">
								<MarkdownEditor
									ariaLabel="Prompt"
									onChange={(value) => (content = value)}
									placeholder={PROMPT_CONTENT_PLACEHOLDER}
									value={content}
								/>
							</div>
						{:else}
							<div
								class="max-h-[50vh] overflow-y-auto rounded-md border border-border/30 bg-muted/50 matte-well p-3 text-body-sm whitespace-pre-wrap dark:border-border/20 dark:bg-muted/80"
								id="prompt-content"
							>
								{content}
							</div>
						{/if}
					</div>
				{/if}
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
