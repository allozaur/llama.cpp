<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Settings, SquarePen } from '@lucide/svelte';
	import {
		ActionIcon,
		DialogConversationShare,
		DialogDiscoverModels,
		DialogGroup,
		DialogGroupPicker,
		DialogMcpServers,
		DialogSearch,
		DialogSettingsChat,
		ModelsManagerModelDrawer,
		SettingsSheet,
		SidebarNavigationActions,
		SidebarNavigationConversationDialogs,
		SidebarNavigationConversationList,
		SidebarNavigationHeader,
		SidebarNavigationTitlebarToggle
	} from '#lib/components/app/index.ts';
	import {
		ROUTES,
		SETTINGS_SECTION_SLUGS,
		SIDEBAR_CONTENT_FADE_MS,
		SIDEBAR_KEYS_TEXT,
		SIDEBAR_MIN_WIDTH,
		SIDEBAR_REVEAL_ACTION_DELAY_MS,
		SIDEBAR_TOGGLE_MS,
		SIDEBAR_TOP_INSET
	} from '#lib/constants/index.ts';
	import { SidebarAction, TitlebarLayout } from '#lib/enums/index.ts';
	import { useKeyboardShortcuts } from '#lib/hooks/use-keyboard-shortcuts.svelte.ts';
	import { useSidebarResize } from '#lib/hooks/use-sidebar-resize.svelte.ts';
	import { useSidebarSelection } from '#lib/hooks/use-sidebar-selection.svelte.ts';
	import { RouterService } from '#lib/services/router.service.ts';
	import { chatStore, conversationsStore, deviceStore, uiStore } from '#lib/stores/index.ts';
	import type { SettingsTarget } from '#lib/types/index.ts';
	import { hapticTap } from '#lib/utils/index.ts';
	import { goto } from '#lib/utils/navigation.ts';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import { fade } from 'svelte/transition';

	const { handleKeydown } = useKeyboardShortcuts({
		openModelsManager: () => handleSidebarAction(SidebarAction.MANAGE_MODELS),
		openSearch: () => handleSidebarAction(SidebarAction.SEARCH),
		openSettings: () => handleSidebarAction(SidebarAction.SETTINGS),
		toggleSidebar: () => toggleExpandedMode()
	});

	let innerWidth = $state(0);
	/** Set while the collapsed sidebar is revealed by hovering its logo, until the pointer leaves it. */
	let isPeeking = $state(false);
	/** Set after the toggle closes the sidebar under the pointer, until the pointer leaves the logo. */
	let isPeekSuppressed = $state(false);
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
	const isStripHidden = $derived(!uiStore.isSidebarExpanded && !isOnMobile && !isPeeking);
	// once settled, the collapsed sidebar keeps its full width, floating over the page,
	// so a peek only fades it in instead of resizing it
	const isFloating = $derived(!uiStore.isSidebarExpanded && !isOnMobile && !isDocked);
	// on desktop the logo is the sidebar's toggle: a click keeps it always shown, the next
	// lets it go back to auto-hiding
	const isLogoToggle = $derived(innerWidth > 768);
	const titlebarLayout = $derived(deviceStore.titlebarLayout);
	const isNativeOverlay = $derived(titlebarLayout === TitlebarLayout.NATIVE_OVERLAY);
	// title bar given to the page: a key beside the window buttons toggles the sidebar, in place of the logo
	const isTitlebarToggleShown = $derived(
		isNativeOverlay || titlebarLayout === TitlebarLayout.CHROME_OVERLAY
	);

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
		if (!isPeekSuppressed) {
			isPeeking = true;
		}
	}

	function handleAsideFocusOut(event: FocusEvent) {
		if (!asideEl?.contains(event.relatedTarget as Node | null)) {
			isPeeking = false;
		}
	}

	// a filed-away chat shows in no section, so a selection never reaches it
	const sidebarConversations = $derived(
		conversationsStore.conversations.filter((c) => !c.archived)
	);

	const selection = useSidebarSelection(() => sidebarConversations);

	$effect(() => {
		if (!uiStore.isSidebarExpanded && selection.isSelectionMode) selection.exit();
	});

	$effect(() => {
		if (deviceStore.isMobile && page.route.id === ROUTES.SEARCH) {
			uiStore.isSidebarExpanded = false;
		}
	});

	let currentChatId = $derived(page.params.id);
	let searchOpen = $state(false);

	// a phone shows the search as a full-height sheet, once the sidebar has stepped aside
	function openSearch() {
		afterMobileClose(() => (searchOpen = true));
	}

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

	function selectConversation(id: string) {
		navigateBehind(() => goto(RouterService.chat(id)));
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
		if (!deviceStore.isMobile || !uiStore.isSidebarExpanded) {
			void go();

			return;
		}

		void go()
			.then(tick)
			.finally(() => requestAnimationFrame(() => (uiStore.isSidebarExpanded = false)));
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
	const resize = useSidebarResize(() => asideEl, toggleExpandedMode);

	/** A dialog owns the screen on a phone, so the expanded list steps aside for it. */
	function openDialog(open: () => void): void {
		afterMobileClose(open);
	}

	/** Runs a sidebar action, whether picked from the icon strip, the search dialog or a shortcut. */
	function handleSidebarAction(action: SidebarAction): void {
		switch (action) {
			case SidebarAction.NEW_CHAT:
				navigateBehind(() => conversationsStore.openNewChat({ inNewTab: true }));

				break;
			case SidebarAction.SEARCH:
				openSearch();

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

<svelte:window bind:innerWidth onkeydown={handleKeydown} />

{#if innerWidth > 768 || page.route.id !== ROUTES.SEARCH}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<aside
		bind:this={asideEl}
		style:--sidebar-top={SIDEBAR_TOP_INSET[titlebarLayout]}
		class={[
			'fixed md:sticky top-0 left-0 md:left-0 md:ml-2 pt-2 z-0 w-(--sidebar-reveal)',
			// over the tabs in the title bar (z-25) while it peeks
			isTitlebarToggleShown ? 'md:z-26' : 'md:z-20',
			'h-dvh md:top-(--sidebar-top) md:mt-(--sidebar-top) md:h-[calc(100dvh-var(--sidebar-top)-0.625rem)]',
			// phone: it stays put under the page, which slides aside to uncover it
			isOnMobile && 'bg-(--sidebar-reveal-bg)',
			// concentric with the footer group inset in it (--surface-sidebar-radius in app.css)
			'md:rounded-(--surface-sidebar-radius)',
			'flex flex-col justify-between',
			// desktop only: on a phone the background follows the reveal frame by frame
			'md:transition-[width,padding,margin,background-color,box-shadow,backdrop-filter] md:duration-200 md:ease-out',
			(uiStore.isSidebarResizing || isSnapping) && 'md:duration-0',
			resize.isSettling && 'md:duration-300 md:ease-[cubic-bezier(0.34,1.56,0.64,1)]',
			isDocked && !uiStore.isSidebarExpanded ? 'md:w-12' : 'md:w-(--sidebar-width)',
			(uiStore.isSidebarExpanded || (isFloating && isPeeking)) &&
				'md:sidebar-surface max-md:shadow-(--elevation-surface)',
			isFloating && 'md:-mr-[calc(var(--sidebar-width)-3rem)]',
			isStripHidden && 'md:pointer-events-none',
			// on a phone the expanded chat form fills the screen, so the logo button over
			// its corner fades away (and goes inert) until the form collapses
			'max-md:transition-opacity',
			isHiddenByChatForm && 'opacity-0',
			uiStore.isSidebarExpanded && 'is-expanded',
			!isOnMobile && 'app-open-fade'
		]}
		inert={isHiddenByChatForm || (isOnMobile && !uiStore.isSidebarExpanded)}
		onfocusin={peek}
		onfocusout={handleAsideFocusOut}
		onmouseleave={() => (isPeeking = false)}
	>
		<!-- phone: inset so the logo lands where the page's menu toggle sits. Desktop: rows keep the open width while the sidebar slides or is dragged narrower, clipped instead of reflowing -->
		<div
			style:--sidebar-min-width={SIDEBAR_MIN_WIDTH}
			class={[
				'flex min-h-0 flex-1 flex-col md:overflow-x-clip md:*:w-[max(var(--sidebar-width),var(--sidebar-min-width))]',
				isOnMobile && 'sidebar-reveal-content px-2 pt-[calc(var(--corner-control-top)-0.5rem)]'
			]}
		>
			{#if isTitlebarToggleShown}
				<!-- the header the window buttons and the toggle sit in -->
				{#if isNativeOverlay}
					<div
						aria-hidden="true"
						class="h-[calc(var(--titlebar-area-height)/2+0.75rem)] shrink-0"
					></div>
				{/if}
			{:else}
				<SidebarNavigationHeader
					{isLogoToggle}
					{isOnMobile}
					{isStripHidden}
					onLogoEnter={peek}
					onLogoLeave={() => (isPeekSuppressed = false)}
					onSearch={() => handleSidebarAction(SidebarAction.SEARCH)}
					onToggle={toggleExpandedMode}
				/>
			{/if}

			<!-- the hidden strip's content goes inert, not only invisible: descendants can opt
			     back into visibility (an open CollapsibleRegion) and pointer events (the inline
			     style of a context-menu trigger), and would catch clicks meant for the page -->
			<div
				in:fade={{ duration: SIDEBAR_CONTENT_FADE_MS }}
				out:fade={{ duration: SIDEBAR_CONTENT_FADE_MS }}
				class="flex min-h-0 flex-1 flex-col gap-7 max-md:mt-6 md:gap-1 md:transition-opacity md:duration-150 md:ease-out {isStripHidden
					? 'md:opacity-0 md:invisible'
					: ''}"
				inert={isStripHidden}
			>
				<!-- a phone has New chat and Settings pinned under the conversations instead -->
				{#if !isOnMobile}
					<SidebarNavigationActions
						class="px-2 md:mb-3 {isTitlebarToggleShown ? '' : 'md:mt-3'}"
						onAction={handleSidebarAction}
						onNavigate={navigateBehind}
					/>
				{/if}

				<!-- on a phone only the conversations scroll, fading out above the pinned keys -->
				<div
					class="flex min-h-0 flex-1 flex-col overflow-y-auto opacity-(--sidebar-fade) max-md:pb-6 max-md:mask-[linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]"
				>
					<SidebarNavigationConversationList
						allSelectedArePinned={selection.allSelectedArePinned}
						allVisibleSelected={selection.allVisibleSelected}
						class="px-2"
						conversations={conversationsStore.conversations}
						{currentChatId}
						isSelectionMode={selection.isSelectionMode}
						onBulkArchive={selection.bulkArchive}
						onBulkDelete={selection.bulkDelete}
						onBulkExport={selection.bulkExport}
						onBulkPinToggle={selection.bulkPinToggle}
						onCloseSelection={selection.exit}
						onEnterSelectionMode={selection.enter}
						onRowMouseDown={selection.rowMouseDown}
						onSelect={selectConversation}
						onSelectAllToggle={selection.toggleAllVisible}
						onSelectionClick={selection.selectionClick}
						onStop={handleStopGeneration}
						onToggleSelect={selection.toggle}
						pinStateIsMixed={selection.pinStateIsMixed}
						selectedIds={selection.selectedIds}
						someVisibleSelected={selection.someVisibleSelected}
						visibleCount={selection.visibleCount}
					/>
				</div>

				<!-- a phone keeps its own keys pinned under the conversations: Settings to the left
				     corner, New chat to the right; on a wider screen those actions sit at the top of the
				     sidebar with the rest -->
				{#if isOnMobile}
					<div class="flex shrink-0 items-center justify-between px-2 pb-safe-3">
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
				onpointerdown={resize.handlePointerDown}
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
	<SidebarNavigationTitlebarToggle
		aside={asideEl}
		onToggle={toggleExpandedMode}
		showOnHover={isNativeOverlay}
	/>
{/if}

<SidebarNavigationConversationDialogs onArchived={selection.dropHidden} />

<DialogSettingsChat
	bind:open={settingsDialogOpen}
	initialKey={settingsTarget?.key}
	initialSection={settingsTarget?.slug}
/>

{#if isOnMobile}
	<SettingsSheet bind:open={settingsSheetOpen} target={settingsTarget} />
{/if}

<DialogSearch
	bind:open={searchOpen}
	onAction={handleSidebarAction}
	onOpenSetting={openSettingsAt}
/>

<DialogMcpServers bind:open={uiStore.mcpServersOpen} />

<DialogDiscoverModels bind:open={uiStore.discoverModelsOpen} />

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
