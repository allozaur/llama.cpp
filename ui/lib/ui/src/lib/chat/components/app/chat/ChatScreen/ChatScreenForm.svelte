<script lang="ts">
	import { ChatForm } from '#lib/chat/components/app/index.ts';
	import { SYSTEM_MESSAGE_PLACEHOLDER } from '#lib/chat/constants/index.ts';
	import { MessageRole } from '#lib/chat/enums/index.ts';
	import { useDraftMessages } from '#lib/chat/hooks/use-draft-messages.svelte.ts';
	import {
		chatStore,
		conversationsStore,
		deviceStore,
		serverStore
	} from '#lib/chat/stores/index.ts';
	import type { DatabaseMessageExtra } from '#lib/chat/types/index.ts';
	import { hapticTap, shouldTypeToFocus } from '#lib/chat/utils/index.ts';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, type Snippet, tick, untrack } from 'svelte';

	interface Props {
		/** Shown above the form's card and moving with it: the chat screen's alerts. */
		above?: Snippet;
		/** Shows the agent's controls under the card: an agent session's, read without them. */
		agentControls?: boolean;
		class?: string;
		disabled?: boolean;
		/** The form of a session that cannot go on takes nothing, none of its actions either. */
		inert?: boolean;
		/** An attachment is on its way (a mentioned file being read): sending waits for it. */
		isAttaching?: boolean;
		isLoading?: boolean;
		onFileRemove?: (fileId: string) => void;
		onFileMention?: (path: string) => void;
		onFileUpload?: (files: File[]) => void;
		/** The message being written, on each change. Not the system message edited in its place. */
		onMessageChange?: (message: string) => void;
		onSend?: (
			message: string,
			files?: ChatUploadedFile[],
			attachments?: DatabaseMessageExtra[]
		) => Promise<boolean>;
		onStop?: () => void;
		uploadedFiles?: ChatUploadedFile[];
	}

	let {
		above,
		agentControls = false,
		class: className,
		disabled = false,
		inert = false,
		isAttaching = false,
		isLoading = false,
		onFileMention,
		onFileRemove,
		onFileUpload,
		onMessageChange,
		onSend,
		onStop,
		uploadedFiles = $bindable([])
	}: Props = $props();

	let chatFormRef: ChatForm | undefined = $state(undefined);

	let formWrapperEl: HTMLDivElement | undefined = $state();
	let chatId = $derived(page.params.id as string | undefined);

	$effect(() => {
		if (!formWrapperEl) return;

		const formEl = formWrapperEl.querySelector('form') as HTMLElement | null;

		if (!formEl) return;

		// Every write restyles the whole conversation, so it happens only when the rounded height
		// changes, on the chat screen around the last assistant message that reads it, and in the
		// next frame: written from this observer, the stick-to-bottom's observer reading the page
		// height right after would force that restyle and a layout on the spot
		const heightTarget = formEl.closest<HTMLElement>('.chat-screen') ?? document.documentElement;

		let heightFrame: number | null = null;
		let lastFormHeight = -1;

		const updateHeight = () => {
			heightFrame = null;

			const height = Math.round(formEl.getBoundingClientRect().height);

			if (height === lastFormHeight) return;

			lastFormHeight = height;
			heightTarget.style.setProperty('--chat-form-height', `${height}px`);
		};

		updateHeight();

		const resizeObserver = new ResizeObserver(() => {
			heightFrame ??= requestAnimationFrame(updateHeight);
		});

		resizeObserver.observe(formEl);

		return () => {
			resizeObserver.disconnect();

			if (heightFrame !== null) cancelAnimationFrame(heightFrame);

			heightTarget.style.removeProperty('--chat-form-height');
		};
	});
	$effect(() => {
		const text = message;

		if (!isSystemMode) untrack(() => onMessageChange?.(text));
	});

	let hasLoadingAttachments = $derived(isAttaching || uploadedFiles.some((f) => f.isLoading));
	let message = $state('');
	// attachments already processed for sending, e.g. those of a queued message handed back
	let attachments = $state<DatabaseMessageExtra[]>([]);
	let previousIsLoading = $derived(isLoading);

	let isSystemMode = $state(false);
	let stashedDraft = $state<{ files: ChatUploadedFile[]; message: string } | null>(null);

	const { clearDraft } = useDraftMessages({
		getAttachments: () => attachments,
		getChatId: () => chatId,
		getFiles: () => (isSystemMode ? (stashedDraft?.files ?? []) : uploadedFiles),
		getMessage: () => (isSystemMode ? (stashedDraft?.message ?? '') : message),
		setAttachments: (a) => (attachments = a),
		setFiles: (f) => (uploadedFiles = f),
		setMessage: (m) => (message = m)
	});

	function handleFilesAdd(files: File[]) {
		onFileUpload?.(files);
	}

	async function handleSubmit() {
		if (isSystemMode) return handleSystemSubmit();

		if (
			(!message.trim() && uploadedFiles.length === 0 && attachments.length === 0) ||
			disabled ||
			hasLoadingAttachments ||
			// typing is fine while the server connects, sending waits for it
			serverStore.isConnecting
		)
			return;

		if (!chatFormRef?.checkModelSelected()) return;

		// the message goes: a phone confirms it by feel. Before any await, so it still runs inside
		// the tap or keypress that sent it, which iOS needs to play the tick
		hapticTap();

		const messageToSend = message.trim();
		const filesToSend = [...uploadedFiles];
		const attachmentsToSend = [...attachments];

		message = '';
		uploadedFiles = [];
		attachments = [];
		clearDraft();

		// called in the same task: the page still sees the form as it was sent (expanded or not)
		const success = await onSend?.(messageToSend, filesToSend, attachmentsToSend);

		if (!success) {
			message = messageToSend;
			uploadedFiles = filesToSend;
			attachments = attachmentsToSend;
			await tick();
			chatFormRef?.expandForMessage();
		}
	}

	// The form itself turns into the system message editor, whether or not the conversation
	// shows its system message

	function handleSystemPromptClick() {
		const existing = conversationsStore.activeMessages.find((m) => m.role === MessageRole.SYSTEM);

		stashedDraft = { files: uploadedFiles, message };
		const current = conversationsStore.activeConversation
			? existing?.content
			: chatStore.pendingSystemMessage;

		message = current && current !== SYSTEM_MESSAGE_PLACEHOLDER ? current : '';
		uploadedFiles = [];
		isSystemMode = true;
		void tick().then(() => chatFormRef?.focus());
	}

	function exitSystemMode(restoreDraft: boolean) {
		isSystemMode = false;

		if (restoreDraft && stashedDraft) {
			message = stashedDraft.message;
			uploadedFiles = stashedDraft.files;
		}

		stashedDraft = null;
		void tick().then(() => chatFormRef?.focus());
	}

	async function handleSystemSubmit() {
		const content = message.trim();

		if (!content) return;

		const draft = stashedDraft ?? { files: [], message: '' };

		isSystemMode = false;
		stashedDraft = null;
		message = draft.message;
		uploadedFiles = draft.files;

		await chatStore.saveSystemPrompt(content);
	}

	function handleUploadedFileRemove(fileId: string) {
		onFileRemove?.(fileId);
	}

	export function openWorkingDirectoryPicker() {
		chatFormRef?.openWorkingDirectoryPicker();
	}

	// Auto-focus must not steal focus already claimed elsewhere (e.g. the system
	// message editor opened just before a navigation)
	function focusFormUnlessCaptured() {
		const active = document.activeElement;

		if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) return;

		chatFormRef?.focus();
	}

	// Typing while nothing takes text starts the message: focused during keydown, the
	// character the key types lands in the form
	function handleWindowKeydown(event: KeyboardEvent) {
		if (isSystemMode && event.key === 'Escape') {
			exitSystemMode(true);

			return;
		}

		if (disabled || deviceStore.isMobile || !shouldTypeToFocus(event)) return;

		chatFormRef?.focus();
	}

	onMount(() => {
		if (!deviceStore.isMobile) {
			setTimeout(focusFormUnlessCaptured, 100);
		}
	});

	afterNavigate((navigation) => {
		if (navigation?.from != null && !deviceStore.isMobile) {
			setTimeout(focusFormUnlessCaptured, 100);
		}
	});

	$effect(() => {
		if (previousIsLoading && !isLoading) {
			setTimeout(focusFormUnlessCaptured, 10);
		}

		previousIsLoading = isLoading;
	});
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div bind:this={formWrapperEl} class="chat-screen-form-wrapper">
	<ChatForm
		bind:this={chatFormRef}
		bind:uploadedFiles
		bind:value={message}
		{above}
		{agentControls}
		attachments={isSystemMode ? [] : attachments}
		class="mx-auto max-w-(--chat-column-width) {className}"
		{disabled}
		expandable
		{inert}
		{isLoading}
		onAttachmentRemove={(index) => (attachments = attachments.filter((_, i) => i !== index))}
		onFileMention={isSystemMode ? undefined : onFileMention}
		onFilesAdd={handleFilesAdd}
		{onStop}
		onSubmit={handleSubmit}
		onSystemModeExit={() => exitSystemMode(true)}
		onSystemPromptClick={handleSystemPromptClick}
		onUploadedFileRemove={handleUploadedFileRemove}
		placeholder={isSystemMode ? 'System message...' : undefined}
		systemMode={isSystemMode}
	/>
</div>
