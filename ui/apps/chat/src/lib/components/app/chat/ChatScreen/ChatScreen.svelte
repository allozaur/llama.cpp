<script lang="ts">
	import ChatScreenActionScrollDown from './ChatScreenActionScrollDown.svelte';
	import ChatScreenColumnHandles from './ChatScreenColumnHandles.svelte';
	import ChatScreenDialogsAndAlerts from './ChatScreenDialogsAndAlerts.svelte';
	import ChatScreenGreeting from './ChatScreenGreeting.svelte';
	import ChatScreenMobileHeader from './ChatScreenMobileHeader.svelte';
	import {
		ChatFormContextGauge,
		ChatMessages,
		ChatScreenDeepLinkPrompt,
		ChatScreenDragOverlay,
		ChatScreenForm,
		ChatScreenServerError,
		ChatScreenSessionUnavailable,
		ChatScreenStreamResumeStatus
	} from '#lib/components/app/index.ts';
	import {
		CHAT_FORM_BOTTOM_OFFSET,
		CHAT_FORM_CHROME_FADE_MS,
		CHAT_FORM_EASE_OUT,
		CHAT_FORM_MOVE_IN_EASING,
		CHAT_FORM_MOVE_IN_MS,
		CHAT_FORM_MOVE_OUT_EASING,
		CHAT_FORM_MOVE_OUT_FADE_END,
		CHAT_FORM_MOVE_OUT_MS,
		CHAT_FORM_MOVE_PAUSE_MS,
		CHAT_FORM_MOVE_SHIFT_PX,
		CHAT_FORM_MOVE_TO_BOTTOM_IN_MS,
		CHAT_FORM_MOVE_TO_BOTTOM_OUT_MS,
		CHAT_FORM_MOVE_WAIT_MAX_MS,
		CHAT_FORM_TYPING_BOTTOM_CLASS,
		CHAT_MESSAGES_ENTER_DELAY_MS,
		ROUTES,
		SESSION_UNAVAILABLE_MESSAGES_OPACITY
	} from '#lib/constants/index.ts';
	import { ChatFormMovePhase, MessageRole } from '#lib/enums/index.ts';
	import { useBackendAvailability } from '#lib/hooks/use-backend-availability.svelte.ts';
	import { useChatScreenActiveModel } from '#lib/hooks/use-chat-screen-active-model.svelte.ts';
	import { useChatScreenDragAndDrop } from '#lib/hooks/use-chat-screen-drag-and-drop.svelte.ts';
	import { useChatScreenFileUpload } from '#lib/hooks/use-chat-screen-file-upload.svelte.ts';
	import { useShowContextGauge } from '#lib/hooks/use-context-gauge.svelte.ts';
	import { useKeyboardShortcuts } from '#lib/hooks/use-keyboard-shortcuts.svelte.ts';
	import { createStickToBottom } from '#lib/hooks/use-stick-to-bottom.svelte.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import {
		chatColumnStore,
		chatStore,
		conversationsStore,
		deviceStore,
		serverStore,
		settingsStore,
		uiStore
	} from '#lib/stores/index.ts';
	import type { DatabaseMessage, DatabaseMessageExtra } from '#lib/types/index.ts';
	import { parseFilesToMessageExtras } from '#lib/utils/browser-only.ts';
	import { findMessageRowId, messageRow, scrollToMessageRow } from '#lib/utils/index.ts';
	import { beforeNavigate, disableScrollHandling, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import { fade } from 'svelte/transition';

	let { showCenteredEmpty = false } = $props();

	let emptyFileNames = $state<string[]>([]);
	let showDeleteDialog = $state(false);
	let showEmptyFileDialog = $state(false);
	// a `?q=` link opens on its conversation: the prompt shows as sent until the sent message and its reply replace it
	// (on a chat route, only once that conversation is loaded, so its history doesn't pop in above it)
	let deepLinkPrompt = $derived(
		!conversationsStore.activeMessages.some((m) => m.role === MessageRole.ASSISTANT) &&
			(!page.params.id || conversationsStore.activeConversation?.id === page.params.id)
			? uiStore.deepLinkPrompt
			: null
	);
	let isEmpty = $derived(
		showCenteredEmpty &&
			!deepLinkPrompt &&
			conversationsStore.activeMessages.length === 0 &&
			!chatStore.isLoading
	);
	// where the form is drawn: follows `isEmpty` once the form has faded out
	let isFormCentered = $state(untrack(() => isEmpty));
	// it fades while it moves between the centered and bottom positions (see moveForm);
	// otherwise its position eases with the form expanding and collapsing
	let isFormMoving = $state(false);
	let isFormHeldAtBottom = $state(false);
	let isFormLifted = $derived(isFormCentered && !isFormHeldAtBottom);
	let formWrapper: HTMLElement | undefined = $state();
	let chatScreenForm: ChatScreenForm | undefined = $state();
	// leaving a session for the new-chat screen empties the messages at once; the last of them stay
	// drawn while the chat form fades out, fading with it, and go once it is out of sight. A phone's
	// form only switches, so there they go at once
	let heldMessages = $state<DatabaseMessage[] | null>(null);
	let heldConversationId = $state<string | undefined>(undefined);
	let lastMessages: DatabaseMessage[] = [];
	let lastConversationId: string | undefined;
	let holdTimer: ReturnType<typeof setTimeout> | undefined;

	// the session the messages drawn belong to. Leaving one by the browser's history lets the
	// session go a moment before its messages: they keep its id meanwhile, so the list is not
	// drawn anew (fading in again) on its way out
	let shownConversationId = $state<string | undefined>(undefined);

	$effect.pre(() => {
		const id = conversationsStore.activeConversation?.id;
		const hasMessages = conversationsStore.activeMessages.length > 0;

		if (id || !hasMessages) shownConversationId = id;
	});

	function holdMessages(messages: DatabaseMessage[], conversationId: string | undefined): void {
		heldMessages = messages;
		heldConversationId = conversationId;
		clearTimeout(holdTimer);
		// a form that does not move after all does not keep them
		holdTimer = setTimeout(() => (heldMessages = null), CHAT_FORM_MOVE_WAIT_MAX_MS);
	}

	// the browser's history changes the route before the session is let go, and both reach the page
	// in one update, which would take the list down before it is held and draw it anew: left for
	// the new-chat screen, the messages are held from here, ahead of that
	beforeNavigate((navigation) => {
		const messages = conversationsStore.activeMessages;
		const leavesForNewChat =
			navigation.to && navigation.from?.params?.id && !navigation.to.params?.id;

		if (!leavesForNewChat || messages.length === 0 || deviceStore.isMobile) return;

		holdMessages(messages, conversationsStore.activeConversation?.id);
	});

	$effect.pre(() => {
		const messages = conversationsStore.activeMessages;

		// the list empties a moment before the route changes, so the emptying is the sign itself
		untrack(() => {
			// a switch to a session whose side panel takes other room swaps them instead: the same
			const isLeft = messages.length === 0 || (uiStore.isChatSwitchAsked && !heldMessages);

			if (isLeft && messages !== lastMessages && lastMessages.length > 0 && !deviceStore.isMobile) {
				holdMessages(lastMessages, lastConversationId);
			}

			lastMessages = messages;
			lastConversationId = conversationsStore.activeConversation?.id ?? lastConversationId;
		});
	});

	$effect(() => {
		const phase = uiStore.chatFormMove;

		if (heldMessages && phase === ChatFormMovePhase.HIDDEN) {
			clearTimeout(holdTimer);
			heldMessages = null;
		}
	});

	// the messages are out of sight while the chat form leaves its place and while the page changes
	// its width; they fade back in with the form
	const isMessagesHidden = $derived(
		uiStore.isChatSwitchAsked ||
			uiStore.chatFormMove === ChatFormMovePhase.LEAVING ||
			uiStore.chatFormMove === ChatFormMovePhase.HIDDEN
	);
	// an agent session opened while llama-server runs without `--agent`: there to read only. It is
	// the session whose messages are drawn: one on its way out keeps its look, its alert and its
	// form as they are until it is out of sight, or the page would change under the fading messages
	const isSessionUnavailable = $derived.by(() => {
		const drawnId = heldMessages ? heldConversationId : shownConversationId;

		return conversationsStore.isUnavailable(
			conversationsStore.conversations.find(({ id }) => id === drawnId)
		);
	});
	let activeErrorDialog = $derived(chatStore.errorDialogState);
	const availability = useBackendAvailability();
	let hasPropsError = $derived(availability.isOffline && !serverStore.isConnecting);
	let isCurrentConversationLoading = $derived(chatStore.isLoading || chatStore.isStreaming());
	let chatFormBottomPosition = $derived.by(() => {
		if (!deviceStore.isMobile) return CHAT_FORM_BOTTOM_OFFSET.desktop;

		if (deviceStore.isStandalone) return CHAT_FORM_BOTTOM_OFFSET.installedApp;

		if (deviceStore.isIOSSafari) return CHAT_FORM_BOTTOM_OFFSET.iosSafari;

		return CHAT_FORM_BOTTOM_OFFSET.phoneBrowser;
	});
	// how far the form floats in from the screen's sides on a phone (its wrapper's
	// left and right below); the expanded sheet insets its content by as much
	let chatFormSideInset = $derived(deviceStore.isStandalone ? '1rem' : '0.5rem');

	// The page is the scroller: it follows new content while the reader sits at
	// the bottom, and otherwise leaves their position alone.
	const stick = createStickToBottom();
	const showContextGauge = useShowContextGauge();
	let stickPin: HTMLDivElement | undefined = $state();
	const activeModel = useChatScreenActiveModel();
	const fileUpload = useChatScreenFileUpload({
		activeModelId: () => activeModel.activeModelId,
		capabilities: () => ({
			hasAudio: activeModel.hasAudioModality,
			hasVideo: activeModel.hasVideoModality,
			hasVision: activeModel.hasVisionModality
		})
	});
	const dragAndDrop = useChatScreenDragAndDrop({
		onDrop: fileUpload.handleFileUpload
	});
	const { handleKeydown } = useKeyboardShortcuts({
		deleteActiveConversation: () => {
			if (conversationsStore.activeConversation) {
				showDeleteDialog = true;
			}
		}
	});

	async function handleDeleteConfirm() {
		const conversation = conversationsStore.activeConversation;

		if (conversation) {
			await conversationsStore.deleteConversation(conversation.id);
		}

		showDeleteDialog = false;
	}

	async function handleSendMessage(
		message: string,
		files?: ChatUploadedFile[],
		attachments?: DatabaseMessageExtra[]
	): Promise<boolean> {
		// before the cleared form collapses: it fades into the conversation from the bottom
		isFormHeldAtBottom = isEmpty && uiStore.isComposerExpanded;

		try {
			return await sendMessage(message, files, attachments);
		} finally {
			// the send failed or was refused: the new chat stays, and so may the centering
			if (isEmpty) isFormHeldAtBottom = false;
		}
	}

	async function sendMessage(
		message: string,
		files?: ChatUploadedFile[],
		attachments: DatabaseMessageExtra[] = []
	): Promise<boolean> {
		const plainFiles = files ? $state.snapshot(files) : undefined;
		const result = plainFiles
			? await parseFilesToMessageExtras(plainFiles, activeModel.activeModelId ?? undefined)
			: undefined;

		if (result?.emptyFiles && result.emptyFiles.length > 0) {
			emptyFileNames = result.emptyFiles;
			showEmptyFileDialog = true;

			if (files) {
				const emptyFileNamesSet = new Set(result.emptyFiles);

				fileUpload.uploadedFiles = fileUpload.uploadedFiles.filter(
					(file) => !emptyFileNamesSet.has(file.name)
				);
			}

			return false;
		}

		// Sending glides to the bottom; a new conversation's first message lands at the top instead
		const sendLanding = conversationsStore.activeConversation ? null : { id: null };

		if (sendLanding) {
			landing = sendLanding;
			stick.holdForLanding();
		} else {
			stick.glideToBottom();
		}

		const extras = [...attachments, ...(result?.extras ?? [])];

		try {
			await chatStore.sendMessage(message, extras.length > 0 ? extras : undefined);
		} finally {
			// the send ended without its message landing (it failed or was aborted)
			if (sendLanding && landing === sendLanding) {
				landing = null;
				stick.releaseLanding();
			}
		}

		return true;
	}

	let lastScrolledConversationId: string | null = null;
	/** The new conversation a send is landing in; its id is set once it shows up. */
	let landing: { id: string | null } | null = null;

	// Every navigation lands anew: this screen outlives its routes, so coming
	// back to the conversation it last landed on (via the new-chat screen)
	// must not count as already landed. The landing also owns the scroll
	// position, so SvelteKit's own reset (or restore, on back/forward) would
	// only move the previous conversation, still on screen, to its top.
	onNavigate((navigation) => {
		lastScrolledConversationId = null;

		if (landing?.id && navigation.to?.params?.id !== landing.id) landing = null;

		// a session scrolls itself once its messages are drawn; one left for the new-chat screen
		// fades out where it is, not scrolled to the top under the eye, and that screen has nothing
		// to scroll
		if (navigation.to?.params?.id || navigation.to?.route.id === ROUTES.START) {
			disableScrollHandling();
		}
	});

	// Lands at the bottom of a conversation the first time its messages render.
	// The resize observer keeps it there while the list settles (lazy rows,
	// syntax highlighting, images) without polling for a stable height.
	async function handleMessagesReady(messageCount: number) {
		const id = conversationsStore.activeConversation?.id ?? null;

		// the conversation a send creates is the first one to show up after it
		if (landing && !landing.id) landing.id = id;

		const isLanding = !!id && landing?.id === id;

		// the reply's row comes after the first message: that message is on the page
		if (
			isLanding &&
			conversationsStore.activeMessages.some((m) => m.role === MessageRole.ASSISTANT)
		) {
			landing = null;
			stick.releaseLanding();
		}

		if (messageCount === 0) return;

		uiStore.messagesDrawnFor = id;

		if (!id || id === lastScrolledConversationId) return;

		lastScrolledConversationId = id;

		// taken by the first conversation that opens: one meant for another conversation
		// (deleted since, say) is dropped, not kept for a later one
		const target = chatStore.scrollTarget;

		chatStore.scrollTarget = null;

		if (target && target.convId === id) {
			await landOnMessage(id, target.messageId);

			return;
		}

		await tick();

		// the first message stays at the top, where the page put it
		if (isLanding) return;

		stick.landAtBottom();
	}

	/**
	 * Lands on one message in place of the bottom, e.g. the one that holds a file picked in
	 * the Library. A message of another branch switches the conversation to that branch
	 * first. A message that is gone lands at the bottom after all.
	 */
	async function landOnMessage(convId: string, messageId: string) {
		if (!conversationsStore.activeMessages.some((message) => message.id === messageId)) {
			const all = await conversationsStore.getConversationMessages(convId);

			// only a message the conversation still holds names a branch to switch to
			if (all.some((message) => message.id === messageId)) {
				await conversationsStore.navigateToSibling(messageId);
			}
		}

		await tick();

		const rowId = findMessageRowId(
			conversationsStore.activeMessages,
			messageId,
			(id) => messageRow(id) !== null
		);
		const row = rowId ? messageRow(rowId) : null;

		if (!row) {
			stick.scrollToBottom();

			return;
		}

		stick.release();
		scrollToMessageRow(row);
	}

	/**
	 * Moves the form between its centered and bottom positions: it fades out
	 * where it is, drifting toward where it goes, and fades
	 * back in from the other side once it is there. Reduced motion keeps only
	 * the fade. Re-reads `isEmpty` after each move, so a flip back mid-move
	 * ends where the screen is. A phone keeps the form at the bottom either way, so there it
	 * only switches, at once.
	 */
	async function moveForm() {
		if (isFormMoving) return;

		if (deviceStore.isMobile) {
			isFormCentered = isEmpty;
			isFormHeldAtBottom = false;
			uiStore.isChatSwitchAsked = false;

			return;
		}

		isFormMoving = true;
		uiStore.chatFormMove = ChatFormMovePhase.LEAVING;

		while (formWrapper && (isFormCentered !== isEmpty || uiStore.isChatSwitchAsked)) {
			const toCenter = isEmpty;
			const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
			// a form that stays where it is (a switch between two sessions) only fades
			const drifts = !reduceMotion && isFormCentered !== isEmpty;
			const shift = drifts ? (toCenter ? -1 : 1) * CHAT_FORM_MOVE_SHIFT_PX : 0;
			const shown = { opacity: 1, transform: 'translateY(0)' };
			// `transform` moves the form on top of the offset that centers it
			const leave = formWrapper.animate(
				[
					shown,
					{
						offset: CHAT_FORM_MOVE_OUT_FADE_END,
						opacity: 0,
						transform: `translateY(${shift * CHAT_FORM_MOVE_OUT_FADE_END}px)`
					},
					{ opacity: 0, transform: `translateY(${shift}px)` }
				],
				{
					duration: toCenter ? CHAT_FORM_MOVE_OUT_MS : CHAT_FORM_MOVE_TO_BOTTOM_OUT_MS,
					easing: CHAT_FORM_MOVE_OUT_EASING,
					fill: 'forwards'
				}
			);

			await leave.finished.catch(() => {});

			// out of sight, the page may change its width (the side panel comes or goes); the form
			// waits a moment for that to settle before it fades back in at its new place
			uiStore.chatFormMove = ChatFormMovePhase.HIDDEN;
			uiStore.isChatSwitchAsked = false;

			if (!reduceMotion) {
				await new Promise((resolve) => setTimeout(resolve, CHAT_FORM_MOVE_PAUSE_MS));
			}

			uiStore.chatFormMove = ChatFormMovePhase.ENTERING;

			isFormCentered = toCenter;
			await tick();
			// lay the new position out while the bottom transition is off, so it does not slide
			formWrapper?.getBoundingClientRect();

			// cancelled in the same frame the entry starts, so it never flashes
			leave.cancel();
			formWrapper?.animate([{ opacity: 0, transform: `translateY(${-shift}px)` }, shown], {
				duration: toCenter ? CHAT_FORM_MOVE_IN_MS : CHAT_FORM_MOVE_TO_BOTTOM_IN_MS,
				easing: CHAT_FORM_MOVE_IN_EASING
			});
		}

		isFormCentered = isEmpty;
		isFormMoving = false;
		uiStore.chatFormMove = null;
		uiStore.isChatSwitchAsked = false;
		isFormHeldAtBottom = false;
	}

	$effect(() => {
		if (isEmpty !== isFormCentered || uiStore.isChatSwitchAsked) untrack(() => void moveForm());
	});

	function handleErrorDialogOpenChange(open: boolean) {
		if (!open) {
			chatStore.dismissErrorDialog();
		}
	}

	$effect(() => {
		stick.setEnabled(!settingsStore.config.disableAutoScroll);
	});

	$effect(() => {
		stick.attach(document.documentElement, document.body, stickPin);

		return () => stick.detach();
	});

	// a session opened behind a phone's open sidebar landed in the locked page: once the page is
	// back and final it lands again, before its messages fade in
	$effect(() => {
		if (!uiStore.isPageSettling) untrack(() => stick.reland());
	});

	// the form growing (the editor expanding, more lines) keeps the latest message
	// in view above it while the reader sits at the bottom
	$effect(() => {
		if (formWrapper) return stick.followSizeOf(formWrapper);
	});
</script>

{#if dragAndDrop.isDragOver}
	<ChatScreenDragOverlay />
{/if}

<svelte:window onkeydown={handleKeydown} onscroll={() => stick.handleScroll()} />

<div
	style:--chat-column-width={chatColumnStore.width === null
		? undefined
		: `${chatColumnStore.width}px`}
	style:--chat-form-bottom-position={chatFormBottomPosition}
	style:--chat-form-side-inset={chatFormSideInset}
	class={[
		'chat-screen relative flex grow flex-col min-h-[calc(100dvh-1rem)] md:min-h-[calc(100dvh-var(--titlebar-area-height)-var(--chat-tabs-offset,0px))] px-4 md:py-0 pt-(--page-top) pb-48',
		// a chat's form row reaches the window's bottom (it pads itself, see ChatForm). By where
		// the form is drawn, not by the route: that changes while the form is still in view
		isFormCentered ? 'md:pb-4' : 'md:pb-0',
		// the lifted form's row hangs below it; measured from the sticky form's place at the
		// bottom, it would make an empty page scroll
		isFormLifted && 'md:overflow-y-clip'
	]}
	ondragenter={dragAndDrop.dragHandlers.dragenter}
	ondragleave={dragAndDrop.dragHandlers.dragleave}
	ondragover={dragAndDrop.dragHandlers.dragover}
	ondrop={dragAndDrop.dragHandlers.drop}
	role="main"
>
	{#if !deviceStore.isMobile}
		<ChatScreenColumnHandles />
	{/if}

	<!-- a phone pins the gauge to the top right, across from the menu toggle: it opens the
	     session drawer, so an agent session has it before there is any context to read. Like the
	     toggle, it steps aside while the expanded chat form covers the screen -->
	{#if deviceStore.isMobile && (showContextGauge.current || agentMode.presented || isSessionUnavailable) && !uiStore.isComposerExpanded}
		<div transition:fade={{ duration: CHAT_FORM_CHROME_FADE_MS }}>
			<ChatFormContextGauge
				class="sidebar-reveal-pin-top fixed top-(--corner-control-top) right-4 z-20"
				corner
			/>
		</div>
	{/if}

	<!-- a phone's chat shows its title and working directory between the corner keys; a new
	     chat has neither yet, and offers the directory in the + menu instead. Like the keys,
	     it steps aside while the expanded chat form covers the screen -->
	{#if deviceStore.isMobile && page.params.id && !uiStore.isComposerExpanded}
		<div transition:fade={{ duration: CHAT_FORM_CHROME_FADE_MS }}>
			<ChatScreenMobileHeader
				onWorkingDirectoryClick={() => chatScreenForm?.openWorkingDirectoryPicker()}
			/>
		</div>
	{/if}

	{#if !isEmpty || heldMessages}
		<!-- a session that cannot go on is there to read: dimmed, its actions out of reach. By a
		     filter, not opacity: the messages fade in by animating their opacity, which would show
		     them bright until the fade ended; a filter dims the fade itself, from its first frame -->
		<!-- they also fade with the chat form when it moves (a new chat opened or left): out with
		     it, hidden while the page changes its width, back in a beat after it -->
		<div
			style:--messages-delay="{isMessagesHidden ? 0 : CHAT_MESSAGES_ENTER_DELAY_MS}ms"
			style:--messages-fade="{isMessagesHidden ? CHAT_FORM_MOVE_OUT_MS : CHAT_FORM_MOVE_IN_MS}ms"
			style:--messages-opacity={isMessagesHidden
				? 0
				: isSessionUnavailable
					? SESSION_UNAVAILABLE_MESSAGES_OPACITY
					: 1}
			class={[
				'contents *:[filter:opacity(var(--messages-opacity))] *:transition-[filter] *:delay-(--messages-delay) *:duration-(--messages-fade)',
				// the last of the fade is cut where the page changes its width, so no trace of them moves
				uiStore.chatFormMove === ChatFormMovePhase.HIDDEN && '*:invisible'
			]}
			inert={isSessionUnavailable}
		>
			<ChatMessages
				conversationId={heldMessages ? heldConversationId : shownConversationId}
				messages={heldMessages ?? (deepLinkPrompt ? [] : conversationsStore.activeMessages)}
				onMessagesReady={handleMessagesReady}
			/>
		</div>

		{#if deepLinkPrompt}
			<ChatScreenDeepLinkPrompt prompt={deepLinkPrompt} />
		{/if}
	{/if}

	<!-- the scroll anchor that keeps the page at its bottom, see createStickToBottom -->
	<div bind:this={stickPin} aria-hidden="true" class="stick-to-bottom-pin"></div>

	<div
		bind:this={formWrapper}
		style:--chat-form-resize-ease={isFormLifted ? CHAT_FORM_EASE_OUT : undefined}
		style:padding-top="var(--chat-form-padding-top)"
		class={[
			// moves between the centered and bottom positions with a fade (see moveForm), at
			// the same height in the page, so the messages never shift
			'group/chat-form-host pointer-events-none md:sticky fixed mt-auto max-md:z-10',
			// the opening fade (see useAppOpen) takes the form and the greeting as one
			'app-open-fade',
			// a phone holds it in place on screen while the page is slid aside
			deviceStore.isMobile && 'sidebar-reveal-pin-bottom',
			// on a phone the expanded form is a sheet: flush with the screen's sides and bottom
			uiStore.isComposerExpanded
				? 'bottom-0 right-0 left-0'
				: deviceStore.isStandalone
					? ['bottom-6 right-4 left-4', CHAT_FORM_TYPING_BOTTOM_CLASS.installedApp]
					: deviceStore.isIOSSafari
						? ['bottom-2 left-2 right-2', CHAT_FORM_TYPING_BOTTOM_CLASS.browser]
						: ['bottom-3 right-2 left-2', CHAT_FORM_TYPING_BOTTOM_CLASS.browser],
			// Lifted on a new chat until the resting card's top edge is on the screen's middle,
			// by its sticky bottom offset and not a translate, which a quick reversal starts a
			// frame ahead of the card's height
			isFormLifted && 'md:[--chat-form-drop:calc(50dvh-1rem-var(--chat-form-resting-height))]',
			isFormLifted && !uiStore.isComposerExpanded
				? 'md:bottom-[calc(var(--chat-form-drop)+1rem)]'
				: // the row under the form reaches the bottom and pads itself (see ChatForm)
					'md:bottom-0',
			!isFormMoving &&
				'transition-[left,right,bottom] duration-400 ease-[var(--chat-form-resize-ease,cubic-bezier(0.3,1.12,0.5,1))] max-md:transition-none motion-reduce:transition-none'
		]}
		data-chat-form-lifted={isFormLifted || undefined}
	>
		<ChatScreenGreeting faded={uiStore.isComposerExpanded} isEmpty={isFormLifted} />

		<!-- the form of a session that cannot go on takes nothing, none of its actions either. What
		     sits above its card is the form's to place, so it keeps its gap wherever the card rests -->
		<ChatScreenForm
			bind:this={chatScreenForm}
			bind:uploadedFiles={fileUpload.uploadedFiles}
			agentControls={isSessionUnavailable}
			class="pointer-events-auto conversation-chat-form"
			disabled={hasPropsError || chatStore.isEditing() || isSessionUnavailable}
			inert={isSessionUnavailable}
			isAttaching={fileUpload.isReadingMention}
			isLoading={isCurrentConversationLoading}
			onFileMention={fileUpload.handleFileMention}
			onFileRemove={fileUpload.handleFileRemove}
			onFileUpload={fileUpload.handleFileUpload}
			onMessageChange={fileUpload.syncFileMentions}
			onSend={handleSendMessage}
			onStop={() => chatStore.stopGeneration()}
		>
			{#snippet above()}
				<!-- over the messages only: the alerts sit between it and the card -->
				{#if stick.farFromBottom && page.route.id === ROUTES.CHAT && page.params.id}
					<ChatScreenActionScrollDown onclick={() => stick.scrollToBottom('smooth')} />
				{/if}

				<ChatScreenServerError />

				{#if isSessionUnavailable}
					<ChatScreenSessionUnavailable />
				{/if}

				{#if page.params.id}
					<ChatScreenStreamResumeStatus />
				{/if}
			{/snippet}
		</ChatScreenForm>
	</div>
</div>

<ChatScreenDialogsAndAlerts
	{activeErrorDialog}
	{emptyFileNames}
	{fileUpload}
	{handleDeleteConfirm}
	{handleErrorDialogOpenChange}
	{showDeleteDialog}
	{showEmptyFileDialog}
/>
