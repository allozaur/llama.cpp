<script lang="ts">
	import SidebarNavigationConversationItem from './SidebarNavigationConversationItem.svelte';
	import SidebarNavigationDropZone from './SidebarNavigationDropZone.svelte';
	import SidebarNavigationGroupSection from './SidebarNavigationGroupSection.svelte';
	import SidebarNavigationSectionHeading from './SidebarNavigationSectionHeading.svelte';
	import SidebarNavigationSelectionBar from './SidebarNavigationSelectionBar.svelte';
	import SidebarNavigationShowMore from './SidebarNavigationShowMore.svelte';
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { FolderPlus, MoreHorizontal } from '@lucide/svelte';
	import { ContextMenuActions, DropdownMenuActions } from '#lib/components/app/index.ts';
	import {
		SIDEBAR_FLUSH_ROWS_CLASS,
		SIDEBAR_LIST_SCROLLER_ATTRIBUTE,
		SIDEBAR_SECTION_IDS,
		SIDEBAR_SECTION_LIST_CLASS,
		SIDEBAR_SECTION_PREVIEW_COUNT,
		SIDEBAR_SECTION_RADIUS_CLASS,
		SIDEBAR_SHOW_MORE_ROW_CLASS
	} from '#lib/constants/index.ts';
	import { SidebarSectionKind } from '#lib/enums/index.ts';
	import {
		conversationsStore,
		deviceStore,
		groupsStore,
		sidebarDragStore,
		uiStore
	} from '#lib/stores/index.ts';
	import type { MenuAction } from '#lib/types/index.ts';
	import { buildConversationTree, lastPathSegment } from '#lib/utils/index.ts';
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';

	interface Props {
		class: string;
		conversations: DatabaseConversation[];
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
	let conversationsById = $derived(new Map(conversations.map((c) => [c.id, c])));

	// Nested sub-sessions stay in the same sidebar section as their root ancestor so they never detach from their parent.
	function sectionAnchorOf(conv: DatabaseConversation): DatabaseConversation {
		let cur = conv;
		const seen = new Set<string>([conv.id]);

		while (cur.parentSessionId) {
			const parent = conversationsById.get(cur.parentSessionId);

			if (!parent || seen.has(parent.id)) break;

			seen.add(parent.id);
			cur = parent;
		}

		return cur;
	}

	// beside group sections it holds the chats in none of them
	let groups = $derived(groupsStore.groups);
	let recentLabel = $derived(groups.length > 0 ? 'Ungrouped' : 'Recent conversations');

	// Every group is a section of its own, between Pinned and Recent. A pinned
	// chat stays in Pinned; any other chat in a group shows in its section only,
	// with its sub-sessions and forks nested under it as in Recent. None of them show a filed-away
	// chat: the search dialog is where those are found.
	let groupSections = $derived(
		groups.map((group) => ({
			group,
			items: conversationTree.filter(({ conversation }) => {
				if (conversation.archived) return false;

				const anchor = sectionAnchorOf(conversation);

				return groupsStore.groupIdOf(anchor) === group.id && !anchor.pinned && !anchor.archived;
			})
		}))
	);

	let pinnedConversations = $derived(
		conversationTree.filter(({ conversation }) => {
			if (conversation.archived) return false;

			const anchor = sectionAnchorOf(conversation);

			return Boolean(anchor.pinned && !anchor.archived);
		})
	);

	let unpinnedConversations = $derived(
		conversationTree.filter(({ conversation }) => {
			if (conversation.archived) return false;

			const anchor = sectionAnchorOf(conversation);

			return !anchor.pinned && !anchor.archived && !groupsStore.groupIdOf(anchor);
		})
	);

	/** How long the other sections take to slide aside for a moved one. */
	const SECTION_MOVE_MS = 200;

	// Pinned, the groups, then Recent; dragging a heading reorders them
	let savedSections = $derived(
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
	);

	// while a section is dragged the others make room for it as it passes them
	let sections = $derived.by(() => {
		const order = sidebarDragStore.sectionOrder;

		if (!order) return savedSections;

		return [...savedSections].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
	});

	let listRoot: HTMLElement | undefined = $state();
	let recentList: HTMLElement | undefined = $state();

	// Recent takes the room the sidebar has left: as many rows as fit above its "Show more" row,
	// never fewer than the other sections show
	let recentPreviewCount = $state(SIDEBAR_SECTION_PREVIEW_COUNT);

	// When shrinking drops a row that overflowed (for instance, a two-line row with a summary that
	// is taller than the first row), remember the list height that overflowed so the next observer
	// tick does not immediately add that same row back and oscillate.
	let blockedRecentFit: {
		count: number;
		minBudget: number;
		scrollerWidth: number;
		signature: string;
	} | null = null;

	function recentFitSignature(count: number): string {
		const suffix = count < unpinnedConversations.length ? 'more' : 'all';

		return `${suffix}|${unpinnedConversations
			.slice(0, count)
			.map(({ conversation }) => `${conversation.id}:${conversation.summary ? 1 : 0}`)
			.join('|')}`;
	}

	function fitRecent() {
		const scroller = listRoot?.closest<HTMLElement>(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`);
		const firstRow = recentList?.firstElementChild;
		const last = listRoot?.lastElementChild;
		const total = unpinnedConversations.length;

		if (
			!scroller ||
			!recentList ||
			!(firstRow instanceof HTMLElement) ||
			!last ||
			total === 0 ||
			!uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.RECENT) ||
			uiStore.isSidebarSectionExpanded(SIDEBAR_SECTION_IDS.RECENT) ||
			sidebarDragStore.sectionId ||
			sidebarDragStore.convId
		) {
			return;
		}

		const firstRowHeight = firstRow.getBoundingClientRect().height;

		if (firstRowHeight === 0) return;

		const scrollerRect = scroller.getBoundingClientRect();
		const contentBottom =
			last.getBoundingClientRect().bottom - scrollerRect.top + scroller.scrollTop;
		const paddingBottom = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
		const recentListHeight = recentList.getBoundingClientRect().height;
		// Budget is invariant under recentPreviewCount changes because recentListHeight cancels out.
		const budget = scroller.clientHeight - paddingBottom - (contentBottom - recentListHeight);
		const room = budget - recentListHeight;
		const shownRows = Math.min(recentPreviewCount, total);
		const rows = Array.from(recentList.children).slice(0, shownRows) as HTMLElement[];

		if (rows.length < shownRows) return;

		let plainHeight = 0;
		let summaryHeight = 0;

		for (let i = 0; i < shownRows; i++) {
			const h = rows[i].getBoundingClientRect().height;

			if (unpinnedConversations[i].conversation.summary) {
				if (summaryHeight === 0) summaryHeight = h;
			} else if (plainHeight === 0) {
				plainHeight = h;
			}
		}

		const showMoreEl =
			shownRows < total ? (recentList.children[shownRows] as HTMLElement | undefined) : undefined;
		const showMoreHeight =
			showMoreEl?.getBoundingClientRect().height || plainHeight || firstRowHeight;
		const fallbackRowHeight = plainHeight || firstRowHeight;
		const estimateRowHeight = (index: number) =>
			unpinnedConversations[index].conversation.summary
				? summaryHeight || fallbackRowHeight
				: fallbackRowHeight;

		// Shrink: walk rendered rows from the bottom with their actual heights until the list fits.
		if (room < -1) {
			let nextCount = shownRows;
			let height = recentListHeight;
			let overflowedHeight = recentListHeight;

			while (nextCount > SIDEBAR_SECTION_PREVIEW_COUNT && budget - height < -1) {
				overflowedHeight = height;

				const removedHeight = rows[nextCount - 1].getBoundingClientRect().height;

				height -= removedHeight;

				// Dropping below total brings the "Show more" row back into the list.
				if (nextCount === total) {
					height += showMoreHeight;
				}

				nextCount--;
			}

			if (nextCount < shownRows) {
				blockedRecentFit = {
					count: nextCount + 1,
					minBudget: overflowedHeight,
					scrollerWidth: scroller.clientWidth,
					signature: recentFitSignature(nextCount + 1)
				};
				recentPreviewCount = nextCount;
			}

			return;
		}

		// Grow: fill remaining room without re-trying a count already measured as overflowing.
		if (shownRows >= total) {
			const clamped = Math.max(SIDEBAR_SECTION_PREVIEW_COUNT, total);

			if (recentPreviewCount !== clamped) recentPreviewCount = clamped;

			return;
		}

		let nextCount = shownRows;
		let remaining = room;

		while (nextCount < total) {
			const candidateCount = nextCount + 1;

			if (
				blockedRecentFit &&
				blockedRecentFit.count === candidateCount &&
				blockedRecentFit.scrollerWidth === scroller.clientWidth &&
				blockedRecentFit.signature === recentFitSignature(candidateCount)
			) {
				if (budget < blockedRecentFit.minBudget + 1) break;

				blockedRecentFit = null;
			}

			const est = estimateRowHeight(nextCount);
			// Showing the final row removes "Show more", freeing its height.
			const delta = candidateCount === total ? est - showMoreHeight : est;

			if (remaining < delta) break;

			remaining -= delta;
			nextCount = candidateCount;
		}

		const clamped = Math.max(SIDEBAR_SECTION_PREVIEW_COUNT, nextCount);

		if (clamped !== recentPreviewCount) {
			recentPreviewCount = clamped;
		}
	}

	$effect(() => {
		const scroller = listRoot?.closest(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`);

		if (!listRoot || !scroller || typeof ResizeObserver === 'undefined') return;

		// the sections come and go with pins and groups
		void sections;

		let frame = 0;

		const scheduleFit = () => {
			if (frame) return;

			frame = requestAnimationFrame(() => {
				frame = 0;
				fitRecent();
			});
		};
		const observer = new ResizeObserver(scheduleFit);

		observer.observe(scroller);

		for (const child of listRoot.children) observer.observe(child);

		return () => {
			if (frame) cancelAnimationFrame(frame);

			observer.disconnect();
		};
	});

	$effect(() => {
		void unpinnedConversations.length;
		void uiStore.isSidebarSectionExpanded(SIDEBAR_SECTION_IDS.RECENT);
		untrack(fitRecent);
	});

	// a section lists its first chats until its "Show more" row opens all of it
	function previewOf<T extends { conversation: DatabaseConversation }>(
		sectionId: string,
		items: T[],
		count = SIDEBAR_SECTION_PREVIEW_COUNT
	): T[] {
		// a dragged chat leaves its section until it is dropped somewhere
		const shown = items.filter(({ conversation }) => conversation.id !== sidebarDragStore.convId);

		return uiStore.isSidebarSectionExpanded(sectionId) ? shown : shown.slice(0, count);
	}

	function findConversation(convId: string) {
		return conversationsStore.conversations.find((item) => item.id === convId);
	}

	// a chat pinned but filed away is not in Pinned, so Pinned can still take it back
	function isPinned(convId: string): boolean {
		const conversation = findConversation(convId);

		return Boolean(conversation?.pinned && !conversation.archived);
	}

	// the chats Ungrouped shows: not pinned, not archived, not in a group that is still there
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
	<!-- a phone spaces its sections a little wider than the rows inside them; on a wider screen one slight gap keeps their surfaces apart, and the first one off the sidebar's actions -->
	<div
		bind:this={listRoot}
		class="flex flex-1 flex-col gap-7 md:gap-(--sidebar-section-gap) md:pt-(--sidebar-section-gap)"
	>
		{#each sections as section (section.id)}
			{@const isDragged = section.id === sidebarDragStore.sectionId}

			<!-- the dragged section follows the pointer and, let go, glides into its slot;
			     the others slide aside, the dragged one is already where the pointer is.
			     Sections that come or move otherwise, such as on load, don't slide -->
			<div
				animate:flip={{
					duration: sidebarDragStore.sectionId && !isDragged ? SECTION_MOVE_MS : 0
				}}
				style:transform={isDragged ? `translateY(${sidebarDragStore.sectionOffset}px)` : undefined}
				class={[
					// inset less than the sidebar's actions by the section's own padding, which keeps its rows in line with them
					'md:mx-[calc(var(--sidebar-padding)-var(--sidebar-section-padding))]',
					// opaque under its tint, so the sections it passes do not show through
					isDragged && ['sidebar-drag-surface relative z-20', SIDEBAR_SECTION_RADIUS_CLASS],
					isDragged &&
						sidebarDragStore.settling &&
						'transition-transform duration-200 ease-out-quint'
				]}
				data-sidebar-slot={section.id}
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

{#snippet showMore(sectionId: string, total: number, count = SIDEBAR_SECTION_PREVIEW_COUNT)}
	{#if total > count}
		<!-- only an opened section is long enough for its row to need to stick -->
		<li class={uiStore.isSidebarSectionExpanded(sectionId) ? SIDEBAR_SHOW_MORE_ROW_CLASS : 'p-0'}>
			<SidebarNavigationShowMore
				expanded={uiStore.isSidebarSectionExpanded(sectionId)}
				onToggle={() => uiStore.toggleSidebarSectionExpanded(sectionId)}
			/>
		</li>
	{/if}
{/snippet}

{#snippet conversationItem(conversation: DatabaseConversation, depth = 0)}
	<SidebarNavigationConversationItem
		conversation={{
			archived: conversation.archived,
			currNode: conversation.currNode,
			environment: conversation.environment,
			forkedFromConversationId: conversation.forkedFromConversationId,
			groupId: conversation.groupId,
			id: conversation.id,
			lastModified: conversation.lastModified,
			name: conversation.name,
			parentSessionId: conversation.parentSessionId,
			pinned: conversation.pinned,
			server: conversation.server,
			sessionKind: conversation.sessionKind
		}}
		{depth}
		folder={conversation.cwd ? lastPathSegment(conversation.cwd) : undefined}
		isActive={currentChatId === conversation.id}
		isSelected={selectedIds.has(conversation.id)}
		{isSelectionMode}
		{onEnterSelectionMode}
		{onRowMouseDown}
		{onSelect}
		{onSelectionClick}
		{onStop}
		{onToggleSelect}
		summary={conversation.summary}
	/>
{/snippet}

{#snippet pinnedSection()}
	<SidebarNavigationDropZone
		class="flex flex-col"
		holds={(convId) => isPinned(convId)}
		onDrop={handleDropPinned}
		onPlace={(convId, aboveId) =>
			conversationsStore.placeConversation(convId, pinnedConversations, aboveId)}
		sectionId={SIDEBAR_SECTION_IDS.PINNED}
		tinted
	>
		{#snippet heading()}
			<div class="whitespace-nowrap {className}">
				<SidebarNavigationSectionHeading
					dragId={SIDEBAR_SECTION_IDS.PINNED}
					label="Pinned"
					onToggle={() => uiStore.toggleSidebarSection(SIDEBAR_SECTION_IDS.PINNED)}
					open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.PINNED)}
				/>
			</div>
		{/snippet}

		<Collapsible.Root open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.PINNED)}
			><Collapsible.Content>
				<ul
					class="flex w-full min-w-0 flex-col {SIDEBAR_SECTION_LIST_CLASS} {SIDEBAR_FLUSH_ROWS_CLASS} {className}"
				>
					{#each previewOf(SIDEBAR_SECTION_IDS.PINNED, pinnedConversations) as { conversation, depth } (conversation.id)}
						<li
							transition:fade={uiStore.sidebarRowTransition(SIDEBAR_SECTION_IDS.PINNED)}
							class="group/item relative p-0"
						>
							{@render conversationItem(conversation, depth)}
						</li>
					{/each}

					{@render showMore(SIDEBAR_SECTION_IDS.PINNED, pinnedConversations.length)}
				</ul>
			</Collapsible.Content></Collapsible.Root
		>
	</SidebarNavigationDropZone>
{/snippet}

{#snippet recentSection()}
	<SidebarNavigationDropZone
		class="flex flex-col whitespace-nowrap {className}"
		highlighted={recentMenuOpen || recentDropdownOpen}
		holds={(convId) => isUngrouped(convId)}
		onDrop={handleDropRecent}
		onPlace={(convId, aboveId) =>
			conversationsStore.placeConversation(convId, unpinnedConversations, aboveId)}
		sectionId={SIDEBAR_SECTION_IDS.RECENT}
	>
		{#snippet heading()}
			<!-- shown even with no chats yet: its menu is where a group is created -->
			<ContextMenuActions bind:open={recentMenuOpen} actions={recentActions}>
				<SidebarNavigationSectionHeading
					dragId={SIDEBAR_SECTION_IDS.RECENT}
					highlighted={recentMenuOpen || recentDropdownOpen}
					label={recentLabel}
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
								triggerTooltip="{recentLabel} actions"
							/>
						</div>
					{/snippet}
				</SidebarNavigationSectionHeading>
			</ContextMenuActions>
		{/snippet}

		<Collapsible.Root open={uiStore.isSidebarSectionOpen(SIDEBAR_SECTION_IDS.RECENT)}
			><Collapsible.Content>
				<!-- the empty note is no row, so it keeps its own height -->
				<ul
					bind:this={recentList}
					class="flex w-full min-w-0 flex-col {SIDEBAR_SECTION_LIST_CLASS} {conversations.length
						? SIDEBAR_FLUSH_ROWS_CLASS
						: ''}"
				>
					{#each previewOf(SIDEBAR_SECTION_IDS.RECENT, unpinnedConversations, recentPreviewCount) as { conversation, depth } (conversation.id)}
						<li
							transition:fade={uiStore.sidebarRowTransition(SIDEBAR_SECTION_IDS.RECENT)}
							class="group/item relative p-0"
						>
							{@render conversationItem(conversation, depth)}
						</li>
					{/each}

					{#if conversations.length === 0}
						<li class="px-2 py-4 text-center">
							<p class="mb-4 p-4 text-body-sm text-muted-foreground">No conversations yet</p>
						</li>
					{/if}

					{@render showMore(
						SIDEBAR_SECTION_IDS.RECENT,
						unpinnedConversations.length,
						recentPreviewCount
					)}
				</ul>
			</Collapsible.Content></Collapsible.Root
		>
	</SidebarNavigationDropZone>
{/snippet}
