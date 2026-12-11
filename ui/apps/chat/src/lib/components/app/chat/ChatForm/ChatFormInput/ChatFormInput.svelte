<script lang="ts">
	import type MarkdownEditor from '#lib/components/app/content/MarkdownEditor/MarkdownEditor.svelte';
	import { SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { deviceStore } from '#lib/stores/index.ts';
	import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
	import { toolsStore } from '#lib/stores/tools.svelte.ts';
	import { onMount, tick, type Component, type ComponentProps } from 'svelte';
	import type { ClassValue } from 'svelte/elements';

	interface Props {
		class?: ClassValue;
		/** One line tall, beside the actions instead of above them. */
		compact?: boolean;
		/** The height of the text, which the form reads to know when it fills a line. */
		contentHeight?: number | null;
		disabled?: boolean;
		/** Fill the expanded chat form: the editor takes all its height and scrolls inside. */
		expanded?: boolean;
		onInput?: () => void;
		onKeydown?: (event: KeyboardEvent) => void;
		onPaste?: (event: ClipboardEvent) => void;
		placeholder?: string;
		value?: string;
	}

	let {
		class: className = '',
		compact = false,
		contentHeight = $bindable(null),
		disabled = false,
		expanded = false,
		onInput,
		onKeydown,
		onPaste,
		placeholder = 'Ask anything...',
		value = $bindable('')
	}: Props = $props();

	let editor: ReturnType<typeof MarkdownEditor> | undefined = $state();
	// CodeMirror is its own chunk: a plain textarea takes the typing until it has loaded
	let Editor = $state.raw<Component<ComponentProps<typeof MarkdownEditor>> | undefined>();
	let editorWidgets = $state.raw<ComponentProps<typeof MarkdownEditor>['editingWidgets']>();
	let extensions = $state.raw<ComponentProps<typeof MarkdownEditor>['extensions']>([]);
	let fallback: HTMLTextAreaElement | undefined = $state();
	let box: HTMLDivElement | undefined = $state();

	let livePreview = $derived(settingsStore.config[SETTINGS_KEYS.LIVE_MARKDOWN_PREVIEW] === true);

	// Rendered mention badges label paths by these, so the blocks render again on a change
	let renderKey = $derived(
		`${settingsStore.config[SETTINGS_KEYS.SHOW_FULL_PATH_IN_MENTIONS]}|${toolsStore.serverHome ?? ''}`
	);

	// The editor's content height, mirrored onto this wrapper as a length and reported to the
	// form, which picks its rows by it
	$effect(() => {
		const content = editor?.getContentDOM();

		if (!content) return;

		const observer = new ResizeObserver(() => (contentHeight = content.offsetHeight));

		observer.observe(content);

		return () => observer.disconnect();
	});

	async function loadEditor() {
		const [{ default: component }, { EditorView }, { fileMentionWidgets }] = await Promise.all([
			import('#lib/components/app/content/MarkdownEditor/MarkdownEditor.svelte'),
			import('@codemirror/view'),
			import('./mention-badge-widget')
		]);

		// The form gets the keys and pastes first: whatever it handles (submit, pickers,
		// pasted files) never reaches the editor
		extensions = [
			EditorView.domEventHandlers({
				keydown: (event) => {
					onKeydown?.(event);

					return event.defaultPrevented;
				},
				paste: (event) => {
					onPaste?.(event);

					return event.defaultPrevented;
				}
			}),
			// CodeMirror turns spellcheck, autocorrect and autocapitalize off for code; the
			// message input is prose, so it gets a textarea's defaults back
			EditorView.contentAttributes.of({
				autocapitalize: 'on',
				autocorrect: 'on',
				spellcheck: 'true'
			})
		];
		editorWidgets = fileMentionWidgets;

		// the editor replaces the textarea the user may be typing in: carry the caret and focus over
		const caret = fallback?.selectionStart;
		const focused = fallback !== undefined && document.activeElement === fallback;

		Editor = component;
		await tick();

		if (focused) editor?.focusAt(caret);
	}

	function handleChange(next: string) {
		value = next;
		onInput?.();
	}

	// The box is larger than its text (padding, and the room below it when expanded): a press
	// on it outside the text continues writing at the end, as in a textarea. A press on a
	// scrollbar, past the target's client width, still drags it
	function handleMouseDown(event: MouseEvent) {
		const content = editor?.getContentDOM();
		const target = event.target as HTMLElement;

		if (
			event.button !== 0 ||
			disabled ||
			!content ||
			content.contains(target) ||
			event.offsetX >= target.clientWidth
		) {
			return;
		}

		event.preventDefault();
		editor?.focusAt();
	}

	onMount(() => {
		if (!deviceStore.isMobile) fallback?.focus();

		void loadEditor();
	});

	export function focus() {
		if (deviceStore.isMobile) return;

		editor?.focus();
	}

	/** The element that sets the editor's height. */
	export function getBox() {
		return box;
	}

	export function getContentDOM() {
		return editor?.getContentDOM();
	}

	export function getCaretRect() {
		return editor?.getCaretRect() ?? null;
	}

	/** Cursor offset in the markdown source. */
	export function getCaretOffset(): number {
		return editor?.getCaretOffset() ?? 0;
	}

	export function setCaretOffset(offset: number) {
		editor?.focusAt(offset);
	}

	/** Replace the text as one undoable edit with the cursor at `caret` (e.g. a picked mention). */
	export function replaceText(next: string, caret: number) {
		if (editor) {
			editor.replaceText(next, caret);
		} else {
			handleChange(next);
		}
	}
</script>

<div
	bind:this={box}
	style:height={contentHeight === null ? undefined : `${contentHeight}px`}
	class={[
		'chat-form-input',
		compact ? 'compact' : 'mb-0.5',
		expanded && 'expanded',
		disabled && 'cursor-not-allowed',
		className
	]}
	onmousedown={handleMouseDown}
	role="presentation"
>
	{#if Editor}
		<Editor
			bind:this={editor}
			class="chat-form-editor"
			{disabled}
			editingWidgets={editorWidgets}
			{extensions}
			{livePreview}
			onChange={handleChange}
			{placeholder}
			{renderKey}
			value={value ?? ''}
		/>
	{:else}
		<textarea
			bind:this={fallback}
			class="chat-form-fallback"
			aria-label={placeholder}
			{disabled}
			oninput={(event) => handleChange(event.currentTarget.value)}
			onkeydown={onKeydown}
			onpaste={onPaste}
			{placeholder}
			rows="1"
			value={value ?? ''}
		></textarea>
	{/if}
</div>

<style>
	/* Plain text reads exactly like the former textarea. The height (set from the
	   content) excludes the padding, which the form sets around it; expanded, it grows
	   into the room the form gives the editor */
	.chat-form-input {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		box-sizing: content-box;
		min-height: 2.25rem;
		max-height: var(--max-message-height);
		line-height: 1.5rem;
		/* No height transition: each of its frames fires the form's ResizeObservers, and each of
		   those lays out the whole conversation again */
	}

	.chat-form-input.expanded {
		max-height: none;
	}

	.chat-form-input.compact {
		min-height: 1.5rem;
	}

	/* Every box down to the editor takes the wrapper's height, so the editor scrolls inside it */
	.chat-form-input :global(:is(.chat-form-editor, .markdown-content)) {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}

	.chat-form-input :global(.cm-editor) {
		flex: 1;
		min-height: 0;
	}

	.chat-form-input :global(.cm-scroller) {
		overflow-y: auto;
	}

	/* The content keeps the height of its text: CodeMirror stretches it over the whole
	   editor by default, which would feed the editor's own height back as the content
	   height and hold the form at its expanded size */
	.chat-form-input :global(.cm-content) {
		min-height: 0;
	}

	/* Looks like the editor's first line, so nothing moves when the editor takes over */
	.chat-form-fallback {
		flex: 1;
		min-height: 0;
		padding: 0;
		overflow-y: auto;
		font: inherit;
		line-height: inherit;
		color: inherit;
		field-sizing: content;
		background: transparent;
		border: 0;
		outline: none;
		resize: none;
	}

	.chat-form-fallback::placeholder {
		color: var(--fg-muted);
		text-shadow: var(--text-shadow-engraved);
	}

	/* Rendered paragraphs and lists keep the line height of the text being typed */
	.chat-form-input :global(.cm-md-block :is(p, li)) {
		line-height: inherit;
	}
</style>
