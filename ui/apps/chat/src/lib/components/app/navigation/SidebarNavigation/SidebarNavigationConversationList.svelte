<script lang="ts">
	import SidebarNavigationConversationItem from './SidebarNavigationConversationItem.svelte';
	import SidebarNavigationDropZone from './SidebarNavigationDropZone.svelte';
	import SidebarNavigationFoldedRow from './SidebarNavigationFoldedRow.svelte';
	import SidebarNavigationGroupSection from './SidebarNavigationGroupSection.svelte';
	import SidebarNavigationSectionHeading from './SidebarNavigationSectionHeading.svelte';
	import SidebarNavigationSectionRows from './SidebarNavigationSectionRows.svelte';
	import SidebarNavigationSelectionBar from './SidebarNavigationSelectionBar.svelte';
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { FolderPlus, MoreHorizontal, Pin } from '@lucide/svelte';
	import { ContextMenuActions, DropdownMenuActions } from '#lib/components/app/index.ts';
	import {
		SETTINGS_KEYS,
		SIDEBAR_LIST_SCROLLER_ATTRIBUTE,
		SIDEBAR_RECENTS_LABEL,
		SIDEBAR_SECTION_IDS,
		SIDEBAR_SECTION_CUT_MARGIN_PHONE_PX,
		SIDEBAR_SECTION_CUT_MARGIN_PX,
		SIDEBAR_SECTION_PREVIEW_COUNT,
		SIDEBAR_SECTION_SLOT_ATTRIBUTE
	} from '#lib/constants/index.ts';
	import { SidebarSectionKind } from '#lib/enums/index.ts';
	import {
		chatStore,
		conversationsStore,
		deviceStore,
		groupsStore,
		replyPreviewsStore,
		settingsStore,
		sidebarDragStore,
		uiStore
	} from '#lib/stores/index.ts';
	import type { MenuAction } from '#lib/types/index.ts';
	import {
		buildConversationTree,
		fitSidebarSection,
		isAgentSession,
		lastPathSegment,
		lastReplyPreview,
		type SidebarSectionFit
	} from '#lib/utils/index.ts';
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';

	interface Props {
		class: string;
		conversations: DatabaseSession[];
		currentChatId: string | undefined;
		isSelectionMode?: boolean;
		selectedIds?: Set<string>;
		onSelect: (id: string) => void;
		onStop: (id: string) => void;
		onToggleSelect?: (id: string) => void;
		onEnterSelectionMode?: (id: string) => void;
		onSelectionClick?: (id: string, options: { shiftKey: boolean }) => void;
		onRowMouseDown?: (id: string, event: MouseEvent) => void;
		visibleCount: number;
		allVisibleSelected: boolean;
		someVisibleSelected: boolean;
		allSelectedArePinned: boolean;
		pinStateIsMixed: boolean;
		onSelectAllToggle: () => void;
		onBulkArchive: () => void;
		onBulkPinToggle: () => void;
		onBulkExport: () => void;
		onBulkDelete: () => void;
		onCloseSelection: () => void;
	}

	let {
		allSelectedArePinned,
		allVisibleSelected,
		class: className,
		conversations,
		currentChatId,
		isSelectionMode = false,
		onBulkArchive,
		onBulkDelete,
		onBulkExport,
		onBulkPinToggle,
		onCloseSelection,
		onEnterSelectionMode,
		onRowMouseDown,
		onSelect,
		onSelectAllToggle,
		onSelectionClick,
		onStop,
		onToggleSelect,
		pinStateIsMixed,
		selectedIds = new Set<string>(),
		someVisibleSelected,
		visibleCount
	}: Props = $props();

	let recentMenuOpen = $state(false);
	let recentDropdownOpen = $state(false);
	let listMenuOpen = $state(false);

	// the Recent heading's "more actions" dropdown and its right-click menu, and
	// a right-click anywhere else in the list that no row or heading takes
	const recentActions: MenuAction[] = [
		{ icon: FolderPlus, label: 'New group', onclick: () => uiStore.openGroupDialog() }
	];

	let conversationTree = $derived(buildConversationTree(conversations));

	// Every group is a section of its own, between Pinned and Recent. A pinned
	// chat stays in Pinned; any other chat in a group shows in its section only,
	// with its forks nested under it as in Recent. None of them show a filed-away
	// chat: the search dialog is where those are found.
	let groupSections = $derived(
		groupsStore.groups.map((group) => ({
			group,
			items: conversationTree.filter(
				({ conversation }) =>
					conversation.groupId === group.id && !conversation.pinned && !conversation.archived
			)
		}))
	);

	let pinnedConversations = $derived(
		conversationTree.filter(({ conversation }) => conversation.pinned && !conversation.archived)
	);

	let unpinnedConversations = $derived(
		conversationTree.filter(
			({ conversation }) =>
				!conversation.pinned && !conversation.archived && !groupsStore.groupIdOf(conversation)
		)
	);

	/** How long the other sections take to slide aside for a moved one. */
	const SECTION_MOVE_MS = 200;

	/** Recents closes the list whatever the order of the others: it is the one section not moved. */
	function recentsLast<T extends { id: string }>(list: T[]): T[] {
		const isRecents = ({ id }: T) => id === SIDEBAR_SECTION_IDS.RECENT;

		return [...list.filter((section) => !isRecents(section)), ...list.filter(isRecents)];
	}

	// Pinned and the groups in the order their headings were dragged to, then Recents
	let savedSections = $derived(
		recentsLast(
			uiStore.orderSidebarSections([
				...(pinnedConversations.length > 0
					? [{ id: SIDEBAR_SECTION_IDS.PINNED as string, kind: SidebarSectionKind.PINNED as const }]
					: []),
				...groupSections.map((section) => ({
					...section,
					id: `${SIDEBAR_SECTION_IDS.GROUP_PREFIX}${section.group.id}`,
					kind: SidebarSectionKind.GROUP as const
				})),
				{ id: SIDEBAR_SECTION_IDS.RECENT as string, kind: SidebarSectionKind.RECENT as const }
			])
		)
	);

	// while a section is dragged the others make room for it as it passes them
	let sections = $derived.by(() => {
		const order = sidebarDragStore.sectionOrder;

		if (!order) return savedSections;

		return recentsLast(
			[...savedSections].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
		);
	});

	let listRoot: HTMLElement | undefined = $state();

	// The chats in no group take the room the sidebar has left: as many rows as fit above what
	// follows them, and never fewer than any section's preview. Measured again whenever the
	// list or a section changes size.
	// the session on screen has its messages at hand, so its row follows a reply as it streams
	let openSessionPreview = $derived(lastReplyPreview(conversationsStore.activeMessages));

	// a row says more only when the setting asks: what its session last said and the folder it
	// works in, in agent mode and plain chat alike
	let showsRowDetails = $derived(
		settingsStore.config[SETTINGS_KEYS.SHOW_SIDEBAR_ROW_DETAILS] === true
	);

	// every other row's line is read from the database, again only where it may have changed
	$effect(() => {
		if (!showsRowDetails) return;

		void replyPreviewsStore.refresh(
			conversationsStore.conversations,
			chatStore.getAllLoadingChats()
		);
	});

	/** The beginning of a session's last reply; empty until read, or when it has none. */
	function replyPreviewOf(id: string): string {
		const isOpen = id === conversationsStore.activeConversation?.id;

		return (isOpen && openSessionPreview) || (replyPreviewsStore.get(id) ?? '');
	}

	let recentFit = $state<SidebarSectionFit | null>(null);
	let recentPreviewCount = $derived(Math.max(SIDEBAR_SECTION_PREVIEW_COUNT, recentFit?.count ?? 0));

	// with less room than any section's preview takes, it is a section like the others
	let recentCutHeight = $derived(
		recentFit && recentFit.count >= SIDEBAR_SECTION_PREVIEW_COUNT ? recentFit.height : 0
	);

	function fitRecent() {
		const slot = listRoot?.querySelector<HTMLElement>(
			`[${SIDEBAR_SECTION_SLOT_ATTRIBUTE}="${SIDEBAR_SECTION_IDS.RECENT}"]`
		);

		// a dragged section is off its place in the list
		if (!slot || sidebarDragStore.sectionId) return;

		const fit = fitSidebarSection(
			slot,
			unpinnedConversations.length,
			deviceStore.isMobile ? SIDEBAR_SECTION_CUT_MARGIN_PHONE_PX : SIDEBAR_SECTION_CUT_MARGIN_PX
		);

		if (fit && (fit.count !== recentFit?.count || fit.height !== recentFit?.height)) {
			recentFit = fit;
		}
	}

	$effect(() => {
		const scroller = listRoot?.closest(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`);

		if (!listRoot || !scroller || typeof ResizeObserver === 'undefined') return;

		// the sections come and go with pins and groups
		void sections;

		const observer = new ResizeObserver(fitRecent);

		observer.observe(scroller);

		for (const child of listRoot.children) observer.observe(child);

		return () => observer.disconnect();
	});

	$effect(() => {
		void unpinnedConversations.length;
		untrack(fitRecent);
	});

	function findConversation(convId: string) {
		return conversationsStore.conversations.find((item) => item.id === convId);
	}

	// a chat pinned but filed away is not in Pinned, so Pinned can still take it back
	function isPinned(convId: string): boolean {
		const conversation = findConversation(convId);

		return Boolean(conversation?.pinned && !conversation.archived);
	}

	// the chats Recents shows: not pinned, not archived, not in a group that is still there
	function isUngrouped(convId: string): boolean {
		const conversation = findConversation(convId);

		return Boolean(
			conversation &&
			!conversation.pinned &&
			!conversation.archived &&
			!groupsStore.groupIdOf(conversation)
		);
	}

	/** Dropping on Pinned brings the chat back and pins it, wherever it came from. */
	async function handleDropPinned(convId: string) {
		const conversation = conversationsStore.conversations.find((item) => item.id === convId);

		if (!conversation) return;

		if (conversation.archived) await conversationsStore.setConversationArchived(convId, false);

		if (!conversation.pinned) await conversationsStore.toggleConversationPin(convId);
	}

	/** Dropping on Recent unpins the chat, takes it out of its group and back from the archive. */
	async function handleDropRecent(convId: string) {
		const conversation = conversationsStore.conversations.find((item) => item.id === convId);

		if (!conversation) return;

		if (conversation.pinned) await conversationsStore.toggleConversationPin(convId);

		if (conversation.groupId) await conversationsStore.setConversationGroup(convId, null);

		if (conversation.archived) await conversationsStore.setConversationArchived(convId, false);
	}
</script>

<!-- rows and headings open their own menus; anywhere else, down to the empty
     space under the last section, offers the same actions as the Recent heading -->
<ContextMenuActions bind:open={listMenuOpen} actions={recentActions} disabled={isSelectionMode}>
	<!-- a phone spaces its sections a little wider than the rows inside them -->
	<div bind:this={listRoot} class="flex flex-1 flex-col gap-7 md:gap-6">
		{#each sections as section (section.id)}
			{@const isDragged = section.id === sidebarDragStore.sectionId}

			<!-- the dragged section follows the pointer and, let go, glides into its slot;
			     the others slide aside, the dragged one is already where the pointer is -->
			<div
				animate:flip={{ duration: isDragged ? 0 : SECTION_MOVE_MS }}
				style:transform={isDragged ? `translateY(${sidebarDragStore.sectionOffset}px)` : undefined}
				class={[
					// opaque under its tint, so the sections it passes do not show through
					isDragged && 'sidebar-drag-surface relative z-20 rounded-lg',
					isDragged &&
						sidebarDragStore.settling &&
						'transition-transform duration-200 ease-out-quint'
				]}
				{...{ [SIDEBAR_SECTION_SLOT_ATTRIBUTE]: section.id }}
			>
				{#if section.kind === SidebarSectionKind.PINNED}
					{@render pinnedSection()}
				{:else if section.kind === SidebarSectionKind.GROUP}
					<SidebarNavigationGroupSection
						class={className}
						conversationRow={conversationItem}
						group={section.group}
						items={section.items}
					/>
				{:else}
					{@render recentSection()}
				{/if}
			</div>
		{/each}

		{#if isSelectionMode}
			<SidebarNavigationSelectionBar
				{allVisibleSelected}
				class="sticky top-0 z-10 m-2 mt-0"
				{onBulkArchive}
				{onBulkDelete}
				{onBulkExport}
				{onBulkPinToggle}
				onClose={onCloseSelection}
				{onSelectAllToggle}
				{pinStateIsMixed}
				selectedCount={selectedIds.size}
				someSelectedPinned={allSelectedArePinned}
				{someVisibleSelected}
				{visibleCount}
			/>
		{/if}
	</div>
</ContextMenuActions>

{#snippet conversationItem(conversation: DatabaseSession, depth = 0)}
	<SidebarNavigationConversationItem
		conversation={{
			archived: conversation.archived,
			currNode: conversation.currNode,
			forkedFromConversationId: conversation.forkedFromConversationId,
			groupId: conversation.groupId,
			id: conversation.id,
			lastModified: conversation.lastModified,
			pinned: conversation.pinned,
			title: conversation.title
		}}
		{depth}
		folder={showsRowDetails && conversation.cwd ? lastPathSegment(conversation.cwd) : undefined}
		isActive={currentChatId === conversation.id}
		isAgent={isAgentSession(conversation)}
		isSelected={selectedIds.has(conversation.id)}
		{isSelectionMode}
		isUnavailable={conversationsStore.isUnavailable(conversation)}
		{onEnterSelectionMode}
		{onRowMouseDown}
		{onSelect}
		{onSelectionClick}
		{onStop}
		{onToggleSelect}
		preview={showsRowDetails ? replyPreviewOf(conversation.id) : undefined}
	/>
{/snippet}

{#snippet pinnedSection()}
	<SidebarNavigationDropZone
		class="flex flex-col gap-4 md:gap-0"
		holds={(convId) => isPinned(convId)}
		onDrop={handleDropPinned}
		sectionId={SIDEBAR_SECTION_IDS.PINNED}
	>
		{#snippet heading()}
			<div class="whitespace-nowrap {className}">
				<SidebarNavigationSectionHeading
					dragId={SIDEBAR_SECTION_IDS.PINNED}
					icon={Pin}
					label="Pinned"
					onToggle={() => uiStore.toggleSidebarSection(SIDEBAR_SECTION_IDS.PINNED)}
					open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.PINNED)}
				/>
			</div>
		{/snippet}

		<Collapsible.Root open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.PINNED)}
			><Collapsible.Content>
				<SidebarNavigationSectionRows
					class={className}
					items={pinnedConversations}
					row={conversationItem}
					sectionId={SIDEBAR_SECTION_IDS.PINNED}
				/>
			</Collapsible.Content></Collapsible.Root
		>

		<SidebarNavigationFoldedRow
			class={className}
			items={pinnedConversations}
			open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.PINNED)}
			row={conversationItem}
		/>
	</SidebarNavigationDropZone>
{/snippet}

{#snippet recentSection()}
	<SidebarNavigationDropZone
		class="flex flex-col whitespace-nowrap {className}"
		holds={(convId) => isUngrouped(convId)}
		onDrop={handleDropRecent}
		sectionId={SIDEBAR_SECTION_IDS.RECENT}
	>
		{#snippet heading()}
			<!-- shown even with no chats yet: its menu is where a group is created -->
			<ContextMenuActions bind:open={recentMenuOpen} actions={recentActions}>
				<SidebarNavigationSectionHeading
					highlighted={recentMenuOpen || recentDropdownOpen}
					label={SIDEBAR_RECENTS_LABEL}
					onToggle={() => uiStore.toggleSidebarSection(SIDEBAR_SECTION_IDS.RECENT)}
					open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.RECENT)}
				>
					{#snippet trailing()}
						<!-- shown on hover, and always on a phone, which has none -->
						<div
							class="opacity-0 transition-opacity group-focus-within/heading:opacity-100 group-hover/heading:opacity-100 {recentDropdownOpen ||
							deviceStore.isMobile
								? 'opacity-100'
								: ''}"
						>
							<DropdownMenuActions
								bind:open={recentDropdownOpen}
								actions={recentActions}
								triggerIcon={MoreHorizontal}
								triggerTooltip="{SIDEBAR_RECENTS_LABEL} actions"
							/>
						</div>
					{/snippet}
				</SidebarNavigationSectionHeading>
			</ContextMenuActions>
		{/snippet}

		<Collapsible.Root open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.RECENT)}
			><Collapsible.Content>
				<SidebarNavigationSectionRows
					cutHeight={recentCutHeight}
					items={unpinnedConversations}
					previewCount={recentPreviewCount}
					row={conversationItem}
					sectionId={SIDEBAR_SECTION_IDS.RECENT}
				>
					{#snippet empty()}
						{#if conversations.length === 0}
							<li class="px-2 py-4 text-center">
								<p class="mb-4 p-4 text-body-sm text-muted-foreground">No conversations yet</p>
							</li>
						{/if}
					{/snippet}
				</SidebarNavigationSectionRows>
			</Collapsible.Content></Collapsible.Root
		>

		<SidebarNavigationFoldedRow
			items={unpinnedConversations}
			open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.RECENT)}
			row={conversationItem}
		/>
	</SidebarNavigationDropZone>
{/snippet}
