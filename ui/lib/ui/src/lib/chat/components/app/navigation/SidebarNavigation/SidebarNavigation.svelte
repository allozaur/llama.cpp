<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import {
		PanelLeft,
		PanelLeftClose,
		PanelLeftOpen,
		Search,
		Settings,
		SquarePen
	} from '@lucide/svelte';
	import {
		ActionIcon,
		DialogConversationArchive,
		DialogConversationDelete,
		DialogConversationRename,
		DialogConversationShare,
		DialogGroup,
		DialogGroupPicker,
		DialogMcpServers,
		DialogSearch,
		DialogSettingsChat,
		Logo,
		ModelsManagerModelDrawer,
		SettingsSheet,
		SidebarNavigationActions,
		SidebarNavigationConversationList
	} from '#lib/chat/components/app/index.ts';
	import { ModelsDiscoverDetailsDrawer } from '#lib/chat/components/app/models/discover/index.ts';
	import {
		ROUTES,
		SETTINGS_SECTION_SLUGS,
		SIDEBAR_COLLAPSE_WIDTH,
		SIDEBAR_COLLAPSED_WIDTH,
		SIDEBAR_CONTENT_FADE_MS,
		SIDEBAR_DEFAULT_WIDTH,
		SIDEBAR_KEYS_TEXT,
		SIDEBAR_LIST_END_GAP_PHONE_PX,
		SIDEBAR_LIST_SCROLLER_ATTRIBUTE,
		SIDEBAR_MAX_WIDTH,
		SIDEBAR_MIN_WIDTH,
		SIDEBAR_OVERSTRETCH_PX,
		SIDEBAR_PEEK_HOLD_ATTRIBUTE,
		SIDEBAR_PEEK_QUIET_MS,
		SIDEBAR_REVEAL_ACTION_DELAY_MS,
		SIDEBAR_REVEAL_DRAWN_WAIT_MAX_MS,
		SIDEBAR_SETTLE_MS,
		SIDEBAR_TOGGLE_MS,
		TITLEBAR_CORNER_REACH
	} from '#lib/chat/constants/index.ts';
	import { SidebarAction, TooltipSide } from '#lib/chat/enums/index.ts';
	import { useKeyboardShortcuts } from '#lib/chat/hooks/use-keyboard-shortcuts.svelte.ts';
	import { useMarqueeSelection } from '#lib/chat/hooks/use-marquee-selection.svelte.ts';
	import { usePeekArea } from '#lib/chat/hooks/use-peek-area.svelte.ts';
	import { RouterService } from '#lib/chat/services/router.service.ts';
	import { chatStore, conversationsStore, deviceStore, uiStore } from '#lib/chat/stores/index.ts';
	import type { SettingsTarget } from '#lib/chat/types/index.ts';
	import { buildConversationTree, hapticTap, remToPx } from '#lib/chat/utils/index.ts';
	import { goto } from '#lib/chat/utils/navigation.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { fade } from 'svelte/transition';

	const { handleKeydown } = useKeyboardShortcuts({
		openModelsManager: () => handleSidebarAction(SidebarAction.MANAGE_MODELS),
		openSearch: () => handleSidebarAction(SidebarAction.SEARCH),
		openSettings: () => handleSidebarAction(SidebarAction.SETTINGS),
		toggleSidebar: () => toggleExpandedMode()
	});

	let innerWidth = $state(0);
	/** A phone's floating keys: the list scrolls under them and keeps their height clear at its end. */
	let keysHeight = $state(0);
	let logoHovered = $state(false);
	let titlebarToggleHovered = $state(false);
	/** Set while the pointer is in the area that shows the title bar's sidebar toggle. */
	let isTitlebarCornerHovered = $state(false);
	let titlebarToggleEl = $state<HTMLElement | null>(null);
	/** Set while the collapsed sidebar is revealed by hovering its logo, until the pointer leaves it. */
	let isPeeking = $state(false);
	/** Set after the toggle closes the sidebar under the pointer, until the pointer leaves the logo. */
	let isPeekSuppressed = $state(false);
	/** Until when a hover does not peek: a moment after the peeked sidebar was used and left. */
	let peekQuietUntil = 0;
	/** Keeps the collapsed sidebar in its strip-width slot while it slides closed or before it slides open. */
	let isDocked = $state(false);
	/** Drops the transitions for the frame the sidebar swaps between docked and floating, out of sight. */
	let isSnapping = $state(false);
	let dockTimeout: ReturnType<typeof setTimeout> | undefined;

	const isOnMobile = $derived(deviceStore.isMobile);
	const isHiddenByChatForm = $derived(
		isOnMobile && uiStore.isComposerExpanded && !uiStore.isSidebarExpanded
	);
	// the collapsed sidebar shows only its logo until it is peeked at, which fades the rest in
	// the logo and search keys: a phone's glass key fill; on desktop the sidebar's own neutral
	// surface, more muted than the hovered row's
	const CORNER_KEY_FILL =
		'matte-key max-md:bg-card! max-md:hover:bg-card! max-md:dark:bg-muted-foreground/15! max-md:dark:hover:bg-muted-foreground/15! md:bg-(--surface-muted)! md:hover:bg-(--surface-muted)!';
	const isStripHidden = $derived(!uiStore.isSidebarExpanded && !isOnMobile && !isPeeking);
	// once settled, the collapsed sidebar keeps its full width, floating over the page,
	// so a peek only fades it in instead of resizing it
	const isFloating = $derived(!uiStore.isSidebarExpanded && !isOnMobile && !isDocked);
	// on desktop the logo is the sidebar's toggle: a click keeps it always shown, the next
	// lets it go back to auto-hiding
	const isLogoToggle = $derived(innerWidth > 768);
	// title bar given to the page: the window buttons take the logo's place, and a key beside them
	// toggles the sidebar
	const isTitlebarToggleShown = $derived(deviceStore.isWindowControlsOverlay && !isOnMobile);
	// Chrome paints an opaque box behind its window buttons: the sidebar stays below the strip there
	const isChromeOverlay = $derived(isTitlebarToggleShown && deviceStore.isDesktopChromium);
	// elsewhere the toggle shows on hover, as in a macOS sidebar
	const isToggleOnHover = $derived(isTitlebarToggleShown && !isChromeOverlay);
	// beside the window buttons, search is a title bar key like the toggle
	const isTitlebarSearch = $derived(isToggleOnHover);

	/** Swaps between docked and floating without a transition, on the next frames. */
	function snapDocked(docked: boolean, then?: () => void) {
		isSnapping = true;
		isDocked = docked;

		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				isSnapping = false;
				then?.();
			})
		);
	}

	// a phone's logo, with the sidebar open, goes to the start and steps the sidebar aside once the
	// start is drawn behind it, as a chat picked from the list does
	function goToStart(event?: MouseEvent) {
		event?.preventDefault();
		navigateBehind(() => goto(resolve(ROUTES.START)));
	}

	function toggleExpandedMode() {
		clearTimeout(dockTimeout);

		if (isOnMobile) {
			uiStore.isSidebarExpanded = !uiStore.isSidebarExpanded;

			return;
		}

		if (uiStore.isSidebarExpanded) {
			// slide closed at strip width, kept hidden under the pointer, then float once out of sight
			isPeeking = false;
			isPeekSuppressed = true;
			peekArea.suppress();
			isDocked = true;
			uiStore.isSidebarExpanded = false;
			dockTimeout = setTimeout(() => snapDocked(false), SIDEBAR_TOGGLE_MS);

			return;
		}

		if (isPeeking) {
			// already shown at full width, so only the page slides aside
			isDocked = false;
			uiStore.isSidebarExpanded = true;

			return;
		}

		// dock to strip width out of sight, then slide open from there
		snapDocked(true, () => {
			isDocked = false;
			uiStore.isSidebarExpanded = true;
		});
	}

	function peek() {
		if (!isPeekSuppressed && performance.now() >= peekQuietUntil) {
			isPeeking = true;
		}
	}

	/**
	 * The peeked sidebar did its job (a chat opened, a dialog): it goes at once, and the pointer
	 * still resting where it was does not bring it straight back.
	 */
	function dismissPeek() {
		if (!isPeeking) return;

		isPeeking = false;
		peekQuietUntil = performance.now() + SIDEBAR_PEEK_QUIET_MS;
	}

	// hidden, the sidebar also peeks from the part of the screen it covers when open, as the side
	// panel does from the right: the pointer resting there a moment shows it
	const peekArea = usePeekArea({
		enabled: () =>
			!uiStore.isSidebarExpanded &&
			!isOnMobile &&
			!isPeeking &&
			performance.now() >= peekQuietUntil,
		onPeek: peek,
		side: 'left',
		width: () => uiStore.sidebarWidth ?? remToPx(SIDEBAR_DEFAULT_WIDTH)
	});

	function peekHold(target: EventTarget | null): Element | null {
		return target instanceof Element ? target.closest(`[${SIDEBAR_PEEK_HOLD_ATTRIBUTE}]`) : null;
	}

	// a peeked sidebar stays while the pointer is on what it opened beside itself (a session's
	// miniature), and goes once the pointer has left both
	function handleAsideMouseLeave(event: MouseEvent) {
		const hold = peekHold(event.relatedTarget);

		if (!hold) {
			isPeeking = false;

			return;
		}

		hold.addEventListener(
			'mouseleave',
			(leave) => {
				const to = (leave as MouseEvent).relatedTarget;

				if (!asideEl?.contains(to as Node | null) && !peekHold(to)) isPeeking = false;
			},
			{ once: true }
		);
	}

	function handleAsideFocusOut(event: FocusEvent) {
		if (!asideEl?.contains(event.relatedTarget as Node | null)) {
			isPeeking = false;
		}
	}

	$effect(() => {
		if (!uiStore.isSidebarExpanded) {
			if (isSelectionMode) exitSelectionMode();
		}
	});

	$effect(() => {
		if (deviceStore.isMobile && page.route.id === ROUTES.SEARCH) {
			uiStore.isSidebarExpanded = false;
		}
	});

	// on a phone the sidebar stays open until the chat a tap picked has drawn: the tapped row takes
	// the highlight at once and keeps it, so the list changes once, not again when the route does
	let chosenChatId = $state<string | undefined>();
	let currentChatId = $derived(chosenChatId ?? page.params.id);
	let searchOpen = $state(false);

	// a phone's search sheet rises over the sidebar, which stays open behind it, as under the
	// settings sheet; a chat picked there opens as one picked from the list does
	function openSearch() {
		searchOpen = true;
	}

	let isSelectionMode = $state(false);
	let selectedIds = new SvelteSet<string>();

	let settingsDialogOpen = $state(false);
	// where the settings open: a setting picked in the search, or their first page
	let settingsTarget = $state<SettingsTarget | null>(null);

	// a menu's "Manage …" row asks for a section
	$effect(() => {
		const slug = uiStore.settingsSectionRequest;

		if (!slug) return;

		uiStore.settingsSectionRequest = null;
		openSettingsAt({ slug });
	});
	// a phone's settings: a sheet over the page, where a desktop or tablet opens the dialog
	let settingsSheetOpen = $state(false);
	let renameDraft = $state('');
	let renameOriginalTitle = $state('');

	// a filed-away chat shows in no section, so a selection never reaches it
	const sidebarConversations = $derived(
		conversationsStore.conversations.filter((c) => !c.archived)
	);

	const renderedOrderIds = $derived(
		buildConversationTree(sidebarConversations).map((t) => t.conversation.id)
	);

	const allSelectedArePinned = $derived.by(() => {
		if (selectedIds.size === 0) return false;

		const convs = conversationsStore.conversations;

		for (const id of selectedIds) {
			const c = convs.find((conv) => conv.id === id);

			if (c && !c.pinned) return false;
		}

		return true;
	});

	const pinStateIsMixed = $derived.by(() => {
		if (selectedIds.size === 0) return false;

		const convs = conversationsStore.conversations;

		let anyPinned = false;
		let anyUnpinned = false;

		for (const id of selectedIds) {
			const c = convs.find((conv) => conv.id === id);

			if (!c) continue;

			if (c.pinned) anyPinned = true;
			else anyUnpinned = true;

			if (anyPinned && anyUnpinned) return true;
		}

		return false;
	});

	const visibleSelectionStats = $derived.by(() => {
		const visibleIds = sidebarConversations.map((c) => c.id);

		let selectedVisible = 0;

		for (const id of visibleIds) {
			if (selectedIds.has(id)) selectedVisible++;
		}

		return {
			selectedVisibleCount: selectedVisible,
			visibleCount: visibleIds.length
		};
	});

	function enterSelectionMode(id?: string) {
		isSelectionMode = true;

		if (id !== undefined) {
			selectedIds.add(id);
		}
	}

	function exitSelectionMode() {
		isSelectionMode = false;
		selectedIds.clear();
	}

	function toggleSelected(id: string) {
		if (selectedIds.has(id)) {
			selectedIds.delete(id);
		} else {
			selectedIds.add(id);
		}
	}

	function toggleSelectAllVisible() {
		const visibleIds = sidebarConversations.map((c) => c.id);
		const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

		if (allSelected) {
			for (const id of visibleIds) selectedIds.delete(id);
		} else {
			for (const id of visibleIds) selectedIds.add(id);
		}
	}

	async function handleBulkDelete() {
		const ids = Array.from(selectedIds);

		if (ids.length === 0) return;

		await conversationsStore.bulkDeleteConversations(ids);
		exitSelectionMode();
	}

	async function handleBulkPinToggle() {
		const ids = Array.from(selectedIds);

		if (ids.length === 0) return;

		await conversationsStore.bulkToggleConversationPin(ids);
	}

	/** A chat filed away, with its fork family, leaves the sidebar and so the selection. */
	function dropArchivedFromSelection() {
		const shown = new Set(sidebarConversations.map((c) => c.id));

		for (const id of [...selectedIds]) {
			if (!shown.has(id)) selectedIds.delete(id);
		}
	}

	async function handleBulkArchive() {
		const ids = Array.from(selectedIds);

		if (ids.length === 0) return;

		await conversationsStore.bulkSetConversationsArchived(ids, true);
		dropArchivedFromSelection();
	}

	async function handleBulkExport() {
		const ids = Array.from(selectedIds);

		if (ids.length === 0) return;

		await conversationsStore.bulkExportConversations(ids);
	}

	const marquee = useMarqueeSelection({
		enabled: () => isSelectionMode,
		orderedIds: () => renderedOrderIds,
		selectedIds: () => selectedIds
	});

	function handleRowMouseDown(id: string, event: MouseEvent) {
		if (!isSelectionMode) return;

		marquee.rowMouseDown(id, event);
	}

	function handleSelectionClick(id: string, options: { shiftKey: boolean }): void {
		if (!isSelectionMode) return;

		marquee.rowClick(id, options.shiftKey);
	}

	function selectConversation(id: string) {
		if (deviceStore.isMobile && uiStore.isSidebarExpanded) chosenChatId = id;

		navigateBehind(() => goto(RouterService.chat(id)));
	}

	// the sidebar hosts the rename and delete dialogs for every conversation menu, tabs included
	let renameTarget = $derived(
		conversationsStore.conversations.find((conv) => conv.id === uiStore.conversationRenameId)
	);

	let renameTargetId = $derived(renameTarget?.id);

	// a fresh draft every time the rename dialog opens, not when the conversation changes under it
	$effect.pre(() => {
		if (!renameTargetId) return;

		untrack(() => {
			renameOriginalTitle = renameTarget?.title ?? '';
			renameDraft = renameOriginalTitle;
		});
	});

	async function handleRenameConfirm() {
		const id = renameTarget?.id;

		if (!id) return;

		const nextName = renameDraft.trim();

		if (!nextName || nextName === renameOriginalTitle.trim()) return;

		await conversationsStore.updateConversationName(id, nextName);

		uiStore.conversationRenameId = null;
	}

	function handleRenameCancel() {
		uiStore.conversationRenameId = null;
		renameDraft = '';
		renameOriginalTitle = '';
	}

	async function handleDeleteConfirm() {
		const id = uiStore.conversationDeleteId;

		uiStore.conversationDeleteId = null;

		if (!id) return;

		await conversationsStore.deleteConversation(id, { deleteWithForks: false });
	}

	function handleDeleteCancel() {
		uiStore.conversationDeleteId = null;
	}

	async function handleArchiveConfirm() {
		const id = uiStore.conversationArchiveId;

		uiStore.conversationArchiveId = null;

		if (!id) return;

		await conversationsStore.setConversationArchived(id, true);
		dropArchivedFromSelection();
	}

	function handleArchiveCancel() {
		uiStore.conversationArchiveId = null;
	}

	function handleStopGeneration(id: string) {
		chatStore.stopGenerationForChat(id);
	}

	/**
	 * A phone opens the page a tap in its sidebar goes to while the current one is still aside,
	 * and slides the sidebar shut once that page has rendered, so it is ready, settled, as it
	 * slides back. Anything else navigates at once.
	 */
	function navigateBehind(go: () => Promise<unknown>): void {
		dismissPeek();

		if (!deviceStore.isMobile || !uiStore.isSidebarExpanded) {
			void go();

			return;
		}

		const from = page.params.id;

		uiStore.messagesDrawnFor = null;

		void go()
			.then(tick)
			.then(() => messagesDrawn(from))
			.finally(() =>
				requestAnimationFrame(() => {
					uiStore.isSidebarExpanded = false;
					chosenChatId = undefined;
				})
			);
	}

	/**
	 * Resolves once the session the route is on has drawn its messages, and the frame that drew
	 * them is over. Drawing a long session takes a frame several times the usual: a sidebar that
	 * slid shut meanwhile would stop midway and jump to its end.
	 */
	function messagesDrawn(from: string | undefined): Promise<void> {
		const id = page.params.id === from ? undefined : page.params.id;
		const startedAt = performance.now();

		return new Promise((resolve) => {
			const check = () => {
				const waited = performance.now() - startedAt;

				if (!id || uiStore.messagesDrawnFor === id || waited > SIDEBAR_REVEAL_DRAWN_WAIT_MAX_MS) {
					requestAnimationFrame(() => resolve());
				} else {
					requestAnimationFrame(check);
				}
			};

			check();
		});
	}

	/**
	 * A phone slides its open sidebar shut first, and only then opens what a tap in it asks for,
	 * so a dialog or the search screen appears once the sidebar is out of the way. Anything else
	 * acts at once.
	 */
	function afterMobileClose(run: () => void): void {
		if (!deviceStore.isMobile || !uiStore.isSidebarExpanded) {
			run();

			return;
		}

		uiStore.isSidebarExpanded = false;
		setTimeout(run, SIDEBAR_REVEAL_ACTION_DELAY_MS);
	}

	let asideEl = $state<HTMLElement | null>(null);
	/** Set briefly after a drag ends past a bound, while the width springs back to it. */
	let isSettling = $state(false);

	// the tab bar sits outside the sidebar, so the width lives on the root
	$effect(() => {
		const width = uiStore.sidebarWidth;

		if (width === null) {
			document.documentElement.style.removeProperty('--sidebar-width');
		} else {
			document.documentElement.style.setProperty('--sidebar-width', `${width}px`);
		}
	});

	// labels and the conversation list fade with the live width, so they follow
	// both the toggle's width transition and a drag below the minimum width
	$effect(() => {
		const el = asideEl;

		if (!el) return;

		const collapsedPx = remToPx(SIDEBAR_COLLAPSED_WIDTH);
		const minPx = remToPx(SIDEBAR_MIN_WIDTH);
		const observer = new ResizeObserver(([entry]) => {
			const fade = (entry.contentRect.width - collapsedPx) / (minPx - collapsedPx);

			el.style.setProperty('--sidebar-fade', String(Math.min(1, Math.max(0, fade))));
		});

		observer.observe(el);

		return () => observer.disconnect();
	});

	function handleResizePointerDown(event: PointerEvent) {
		if (!asideEl || isOnMobile) return;

		event.preventDefault();

		const handle = event.currentTarget as HTMLElement;
		const left = asideEl.getBoundingClientRect().left;
		const minPx = remToPx(SIDEBAR_MIN_WIDTH);
		const maxPx = remToPx(SIDEBAR_MAX_WIDTH);
		const collapsePx = remToPx(SIDEBAR_COLLAPSE_WIDTH);
		const startWidth = uiStore.sidebarWidth;

		let willCollapse = false;

		handle.setPointerCapture(event.pointerId);
		uiStore.isSidebarResizing = true;

		/** Rubber-band offset: grows with the distance, ever slower, never past the overstretch. */
		function stretch(distance: number): number {
			return SIDEBAR_OVERSTRETCH_PX * (1 - 1 / (distance / SIDEBAR_OVERSTRETCH_PX + 1));
		}

		function onPointerMove(moveEvent: PointerEvent) {
			const pointerWidth = moveEvent.clientX - left;

			// past either bound the edge resists harder the further it is pulled,
			// until a pull below the collapse width snaps it to the pointer
			willCollapse = pointerWidth < collapsePx;

			const width = willCollapse
				? Math.max(0, pointerWidth)
				: pointerWidth < minPx
					? minPx - stretch(minPx - pointerWidth)
					: pointerWidth > maxPx
						? maxPx + stretch(pointerWidth - maxPx)
						: pointerWidth;

			// persisted once on release, not on every move
			uiStore.sidebarWidth = Math.round(width);
		}

		function onPointerUp() {
			handle.removeEventListener('pointermove', onPointerMove);
			handle.removeEventListener('pointerup', onPointerUp);
			handle.removeEventListener('pointercancel', onPointerCancel);

			uiStore.isSidebarResizing = false;

			// it reopens at its width from before the drag, without springing on the way out
			if (willCollapse) {
				uiStore.sidebarWidth = startWidth;
				toggleExpandedMode();

				return;
			}

			if (uiStore.sidebarWidth === startWidth) return;

			const width = uiStore.sidebarWidth ?? remToPx(SIDEBAR_DEFAULT_WIDTH);
			const clamped = Math.min(maxPx, Math.max(minPx, width));

			if (clamped !== width) {
				isSettling = true;
				setTimeout(() => (isSettling = false), SIDEBAR_SETTLE_MS);
			}

			uiStore.setSidebarWidth(Math.round(clamped));
		}

		function onPointerCancel() {
			willCollapse = false;
			onPointerUp();
		}

		handle.addEventListener('pointermove', onPointerMove);
		handle.addEventListener('pointerup', onPointerUp);
		handle.addEventListener('pointercancel', onPointerCancel);
	}

	/** A dialog owns the screen on a phone, so the expanded list steps aside for it. */
	function openDialog(open: () => void): void {
		afterMobileClose(open);
	}

	/** Runs a sidebar action, whether picked from the icon strip, the search dialog or a shortcut. */
	function handleSidebarAction(action: SidebarAction): void {
		dismissPeek();

		switch (action) {
			case SidebarAction.NEW_CHAT:
				navigateBehind(() => conversationsStore.openNewChat({ inNewTab: true }));

				break;
			case SidebarAction.SEARCH:
				openSearch();

				break;
			case SidebarAction.LIBRARY:
				navigateBehind(() => goto(resolve(ROUTES.LIBRARY)));

				break;
			case SidebarAction.MANAGE_MODELS:
				openDialog(() => uiStore.openModelsManager());

				break;
			case SidebarAction.MCP_SERVERS:
				openDialog(() => uiStore.openMcpServers());

				break;
			// a dialog on a desktop or tablet; on a phone, a sheet
			case SidebarAction.SETTINGS:
				openSettingsAt(null);

				break;
		}
	}

	/** Where the toggle and the open sidebar end, measured on resize rather than per pointer move. */
	let titlebarCorner = { bottom: 0, right: 0, sidebarRight: 0 };

	$effect(() => {
		const toggle = titlebarToggleEl;
		const aside = asideEl;

		if (!isToggleOnHover || !toggle) return;

		const measure = () => {
			const { bottom, right } = toggle.getBoundingClientRect();

			titlebarCorner = {
				bottom,
				right,
				sidebarRight: aside?.getBoundingClientRect().right ?? right
			};
		};
		const observer = new ResizeObserver(measure);

		observer.observe(toggle);

		if (aside) observer.observe(aside);

		window.addEventListener('resize', measure);
		measure();

		return () => {
			observer.disconnect();
			window.removeEventListener('resize', measure);
		};
	});

	/**
	 * Shows the toggle while the pointer is in the open sidebar's header, or near the window buttons
	 * while it is closed; tracked by position, since an element over the area would take its clicks.
	 */
	function trackTitlebarCorner({ clientX: x, clientY: y }: PointerEvent) {
		if (!isToggleOnHover) return;

		const { bottom, right, sidebarRight } = titlebarCorner;

		isTitlebarCornerHovered = uiStore.isSidebarExpanded
			? x <= sidebarRight && y <= bottom
			: x <= right + TITLEBAR_CORNER_REACH.x && y <= bottom + TITLEBAR_CORNER_REACH.y;
	}

	/** Opens the settings on a section and a setting in it, or on their first page. */
	function openSettingsAt(target: SettingsTarget | null): void {
		// the MCP servers have a dialog of their own, reached from the sidebar while Enable MCP is
		// on; while it is off, the settings open on their first page, where its switch is
		const isMcpServers = target?.slug === SETTINGS_SECTION_SLUGS.EXTENSIONS;

		if (isMcpServers && uiStore.isSidebarActionShown(SidebarAction.MCP_SERVERS)) {
			openDialog(() => uiStore.openMcpServers());

			return;
		}

		settingsTarget = isMcpServers ? null : target;

		// the sheet rises over the sidebar, which stays open behind it
		if (isOnMobile) settingsSheetOpen = true;
		else openDialog(() => (settingsDialogOpen = true));
	}
</script>

<svelte:window
	bind:innerWidth
	onblur={() => (isTitlebarCornerHovered = false)}
	onkeydown={handleKeydown}
	onpointermove={trackTitlebarCorner}
/>
<svelte:document onpointerleave={() => (isTitlebarCornerHovered = false)} />

{#if innerWidth > 768 || page.route.id !== ROUTES.SEARCH}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<aside
		bind:this={asideEl}
		class={[
			// desktop: inset from the window by --sidebar-inset on every side it meets
			'fixed md:sticky top-0 left-0 md:left-0 md:ml-(--sidebar-inset) z-0 w-(--sidebar-reveal)',
			// over the tabs in the title bar (z-25) while it peeks
			isTitlebarToggleShown ? 'md:z-26' : 'md:z-20',
			// under the window buttons, its header row centered on them; below the strip in Chrome
			isChromeOverlay
				? 'pt-2 h-dvh md:top-[calc(var(--titlebar-area-height)+var(--sidebar-inset))] md:mt-[calc(var(--titlebar-area-height)+var(--sidebar-inset))] md:h-[calc(100dvh-var(--titlebar-area-height)-2*var(--sidebar-inset))]'
				: [
						'h-dvh md:top-(--sidebar-inset) md:mt-(--sidebar-inset) md:h-[calc(100dvh-2*var(--sidebar-inset))]',
						isTitlebarToggleShown ? 'max-md:pt-2' : 'pt-2'
					],
			// phone: it stays put under the page, which slides aside to uncover it
			isOnMobile && 'bg-(--sidebar-reveal-bg)',
			// concentric with the footer group inset in it (--surface-sidebar-radius in app.css)
			'md:rounded-(--surface-sidebar-radius)',
			'flex flex-col justify-between',
			// desktop only: on a phone the background follows the reveal frame by frame
			'md:transition-[width,padding,margin,background-color,box-shadow,backdrop-filter] md:duration-200 md:ease-out',
			(uiStore.isSidebarResizing || isSnapping) && 'md:duration-0',
			isSettling && 'md:duration-300 md:ease-[cubic-bezier(0.34,1.56,0.64,1)]',
			isDocked && !uiStore.isSidebarExpanded ? 'md:w-12' : 'md:w-(--sidebar-width)',
			(uiStore.isSidebarExpanded || (isFloating && isPeeking)) &&
				'md:sidebar-surface max-md:shadow-(--elevation-surface)',
			isFloating && 'md:-mr-[calc(var(--sidebar-width)-3rem)]',
			isStripHidden && 'md:pointer-events-none',
			// on a phone the expanded chat form fills the screen, so the logo button over
			// its corner fades away (and goes inert) until the form collapses
			'max-md:transition-opacity',
			isHiddenByChatForm && 'opacity-0',
			uiStore.isSidebarExpanded && 'is-expanded'
		]}
		inert={isHiddenByChatForm || (isOnMobile && !uiStore.isSidebarExpanded)}
		onfocusin={peek}
		onfocusout={handleAsideFocusOut}
		onmouseleave={handleAsideMouseLeave}
	>
		<!-- phone: inset so the logo lands where the page's menu toggle sits -->
		<div
			class={[
				'flex min-h-0 flex-1 flex-col',
				isOnMobile && 'sidebar-reveal-content px-2 pt-[calc(var(--corner-control-top)-0.5rem)]'
			]}
		>
			<div
				class={[
					'px-2 flex items-center justify-between',
					// beside the window buttons, as tall as the title bar less the sidebar's inset above
					// and below, so its keys center on the buttons
					isTitlebarToggleShown &&
						!isChromeOverlay &&
						'md:h-[calc(var(--titlebar-area-height)-2*var(--sidebar-inset))] md:pr-1'
				]}
			>
				<!-- the window buttons sit where the logo would, and the title bar's key toggles the sidebar -->
				<div
					class={['relative', isTitlebarToggleShown && 'invisible']}
					onmouseenter={() => {
						logoHovered = true;
						peek();
					}}
					onmouseleave={() => {
						logoHovered = false;
						isPeekSuppressed = false;
					}}
					role="button"
					tabindex="0"
				>
					<!-- the chat form's add-button key whenever the sidebar shows, open or peeking;
					     no fill while it is hidden; hover and focus never change the fill -->
					<ActionIcon
						ariaLabel={!uiStore.isSidebarExpanded
							? 'Expand navigation'
							: isLogoToggle
								? 'Collapse navigation'
								: 'Go to start'}
						class="pointer-events-auto size-10 rounded-full! md:size-9 {isStripHidden
							? 'bg-transparent! hover:bg-transparent!'
							: CORNER_KEY_FILL}"
						href={uiStore.isSidebarExpanded && !isLogoToggle ? resolve(ROUTES.START) : undefined}
						icon={isLogoToggle && logoHovered
							? uiStore.isSidebarExpanded
								? PanelLeftClose
								: PanelLeftOpen
							: Logo}
						iconSize="size-4.5 md:size-4"
						onclick={!uiStore.isSidebarExpanded || isLogoToggle ? toggleExpandedMode : goToStart}
						size="lg"
						tooltip={!uiStore.isSidebarExpanded
							? 'Open Sidebar'
							: isLogoToggle
								? 'Close Sidebar'
								: undefined}
						tooltipSide={TooltipSide.RIGHT}
					/>
				</div>

				<!-- search is a round key across from the logo, in place of a Search row among the
				     sidebar's actions; it hides with the collapsed strip's content. Beside the window
				     buttons it is a title bar key like the toggle, as far from the edge as they are -->
				{#if !isStripHidden}
					<ActionIcon
						ariaLabel="Search"
						class={isTitlebarSearch
							? 'size-7 rounded-md text-foreground hover:bg-muted-foreground/15!'
							: `size-10 rounded-full! md:size-9 ${CORNER_KEY_FILL}`}
						icon={Search}
						iconSize={isTitlebarSearch ? 'size-4' : 'size-4.5 md:size-4'}
						onclick={() => handleSidebarAction(SidebarAction.SEARCH)}
						size={isTitlebarSearch ? undefined : 'lg'}
						tooltip={isOnMobile ? undefined : 'Search'}
					/>
				{/if}
			</div>

			<!-- the hidden strip's content goes inert, not only invisible: descendants can opt
			     back into visibility (an open CollapsibleRegion) and pointer events (the inline
			     style of a context-menu trigger), and would catch clicks meant for the page -->
			<div
				in:fade={{ duration: SIDEBAR_CONTENT_FADE_MS }}
				out:fade={{ duration: SIDEBAR_CONTENT_FADE_MS }}
				style:--sidebar-keys-height="{keysHeight}px"
				style:--sidebar-list-end-gap="{SIDEBAR_LIST_END_GAP_PHONE_PX}px"
				class="flex min-h-0 flex-1 flex-col gap-7 max-md:relative max-md:mt-6 md:mt-6 md:gap-5 md:transition-opacity md:duration-150 md:ease-out {isStripHidden
					? 'md:opacity-0 md:invisible'
					: ''}"
				inert={isStripHidden}
			>
				<!-- a phone has New chat and Settings pinned under the conversations and Search across
				     from the logo, so only the Library is listed here; the actions read as far under the
				     logo as the conversations read under them: the logo is a filled key and a row's label
				     sits inside its own padding, so the margin above is the larger one -->
				<SidebarNavigationActions
					class="px-2"
					onAction={handleSidebarAction}
					onNavigate={navigateBehind}
				/>

				<!-- on a phone only the conversations scroll, down to the screen's foot: they fade out
				     under the floating keys, and end a gap above them -->
				<div
					{...{ [SIDEBAR_LIST_SCROLLER_ATTRIBUTE]: '' }}
					class="flex min-h-0 flex-1 flex-col overflow-y-auto opacity-(--sidebar-fade) max-md:pb-[calc(var(--sidebar-keys-height)+var(--sidebar-list-end-gap))] max-md:mask-[linear-gradient(to_bottom,black_calc(100%-var(--sidebar-keys-height)),transparent)]"
				>
					<SidebarNavigationConversationList
						{allSelectedArePinned}
						allVisibleSelected={visibleSelectionStats.visibleCount > 0 &&
							visibleSelectionStats.selectedVisibleCount === visibleSelectionStats.visibleCount}
						class="px-2"
						conversations={conversationsStore.conversations}
						{currentChatId}
						{isSelectionMode}
						onBulkArchive={handleBulkArchive}
						onBulkDelete={handleBulkDelete}
						onBulkExport={handleBulkExport}
						onBulkPinToggle={handleBulkPinToggle}
						onCloseSelection={exitSelectionMode}
						onEnterSelectionMode={enterSelectionMode}
						onRowMouseDown={handleRowMouseDown}
						onSelect={selectConversation}
						onSelectAllToggle={toggleSelectAllVisible}
						onSelectionClick={handleSelectionClick}
						onStop={handleStopGeneration}
						onToggleSelect={toggleSelected}
						{pinStateIsMixed}
						{selectedIds}
						someVisibleSelected={visibleSelectionStats.selectedVisibleCount > 0 &&
							visibleSelectionStats.selectedVisibleCount < visibleSelectionStats.visibleCount}
						visibleCount={visibleSelectionStats.visibleCount}
					/>
				</div>

				<!-- a phone keeps its own keys pinned under the conversations: Settings to the left
				     corner, New chat to the right; on a wider screen those actions sit at the top of the
				     sidebar with the rest -->
				{#if isOnMobile}
					<div
						bind:clientHeight={keysHeight}
						class="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between px-2 pb-safe-3 *:pointer-events-auto"
					>
						<ActionIcon
							ariaLabel={SIDEBAR_KEYS_TEXT.SETTINGS}
							class="matte-key size-12 rounded-full! bg-card! hover:bg-card! dark:bg-muted-foreground/15! dark:hover:bg-muted-foreground/15!"
							icon={Settings}
							iconSize="size-5"
							onclick={() => {
								hapticTap();
								handleSidebarAction(SidebarAction.SETTINGS);
							}}
							size="lg"
						/>

						<!-- the sidebar's main action, so the one primary key on it -->
						<Button
							class="h-12 rounded-(--chat-form-single-row-radius) text-body"
							onclick={() => {
								hapticTap();
								handleSidebarAction(SidebarAction.NEW_CHAT);
							}}
							size="lg"
						>
							<SquarePen class="size-icon-md" />

							{SIDEBAR_KEYS_TEXT.NEW_CHAT}
						</Button>
					</div>
				{/if}
			</div>
		</div>

		{#if uiStore.isSidebarExpanded && !isOnMobile}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="peer absolute inset-y-3 -right-1 z-20 hidden w-2 cursor-ew-resize touch-none select-none md:block"
				data-slot="sidebar-resize-handle"
				ondblclick={() => uiStore.setSidebarWidth(null)}
				onpointerdown={handleResizePointerDown}
				title="Drag to resize or hide, double-click to reset"
			></div>

			<!-- the edge strip is clipped to the sidebar's rounded corners without
			     clipping the sidebar itself; faint on hover, solid while dragging -->
			<div
				class={[
					'pointer-events-none absolute inset-0 hidden overflow-hidden rounded-[inherit] transition-opacity duration-150 md:block',
					uiStore.isSidebarResizing ? 'opacity-100' : 'opacity-0 peer-hover:opacity-100'
				]}
			>
				<div
					class={[
						'absolute inset-y-0 right-0 w-1.5',
						uiStore.isSidebarResizing ? 'bg-foreground/15' : 'bg-foreground/6'
					]}
				></div>
			</div>
		{/if}
	</aside>
{/if}

{#if isTitlebarToggleShown}
	<!-- beside the window buttons, out of the drag region; shown on hover and keyboard focus -->
	<div
		bind:this={titlebarToggleEl}
		class={[
			'titlebar-start fixed z-30 flex items-center transition-opacity duration-150 has-[:focus-visible]:opacity-100',
			!isToggleOnHover || isTitlebarCornerHovered ? 'opacity-100' : 'opacity-0'
		]}
	>
		<!-- hover on the button itself, not the strip's full height, swaps the icon -->
		<span
			class="flex"
			onmouseenter={() => (titlebarToggleHovered = true)}
			onmouseleave={() => (titlebarToggleHovered = false)}
			role="presentation"
		>
			<ActionIcon
				ariaLabel={uiStore.isSidebarExpanded ? 'Collapse navigation' : 'Expand navigation'}
				class="size-7 rounded-md text-foreground hover:bg-muted-foreground/15!"
				icon={titlebarToggleHovered
					? uiStore.isSidebarExpanded
						? PanelLeftClose
						: PanelLeftOpen
					: PanelLeft}
				iconSize="size-4"
				onclick={toggleExpandedMode}
				tooltip={uiStore.isSidebarExpanded ? 'Close Sidebar' : 'Open Sidebar'}
			/>
		</span>
	</div>
{/if}

<DialogConversationRename
	bind:open={() => !!renameTarget, (open) => !open && handleRenameCancel()}
	bind:value={renameDraft}
	currentTitle={renameOriginalTitle}
	onCancel={handleRenameCancel}
	onConfirm={handleRenameConfirm}
/>

<DialogConversationArchive
	bind:open={() => uiStore.conversationArchiveId !== null, (open) => !open && handleArchiveCancel()}
	onCancel={handleArchiveCancel}
	onConfirm={handleArchiveConfirm}
/>

<DialogConversationDelete
	bind:open={() => uiStore.conversationDeleteId !== null, (open) => !open && handleDeleteCancel()}
	onCancel={handleDeleteCancel}
	onConfirm={handleDeleteConfirm}
/>

<DialogSettingsChat
	bind:open={settingsDialogOpen}
	initialKey={settingsTarget?.key}
	initialSection={settingsTarget?.slug}
/>

{#if isOnMobile}
	<SettingsSheet bind:open={settingsSheetOpen} target={settingsTarget} />
{/if}

<DialogSearch bind:open={searchOpen} navigate={navigateBehind} onOpenSetting={openSettingsAt} />

<DialogMcpServers bind:open={uiStore.mcpServersOpen} />

<ModelsDiscoverDetailsDrawer />

<DialogGroup />

<DialogGroupPicker />

<DialogConversationShare />

<ModelsManagerModelDrawer />

<style>
	aside {
		@media (max-width: 768px) {
			--size: 1.125rem;
		}
	}
</style>
