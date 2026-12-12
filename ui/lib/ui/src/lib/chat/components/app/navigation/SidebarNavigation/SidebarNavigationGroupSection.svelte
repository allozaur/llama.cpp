<script lang="ts">
	import SidebarNavigationDropZone from './SidebarNavigationDropZone.svelte';
	import SidebarNavigationSectionHeading from './SidebarNavigationSectionHeading.svelte';
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { MoreHorizontal, Pencil, Plus, SquarePen, Trash2 } from '@lucide/svelte';
	import {
		ActionIcon,
		ContextMenuActions,
		DialogConfirmation,
		DropdownMenuActions
	} from '#lib/chat/components/app/index.ts';
	import SidebarNavigationFoldedRow from '#lib/chat/components/app/navigation/SidebarNavigation/SidebarNavigationFoldedRow.svelte';
	import SidebarNavigationSectionRows from '#lib/chat/components/app/navigation/SidebarNavigation/SidebarNavigationSectionRows.svelte';
	import {
		SIDEBAR_ROW_INSET_CLASS,
		SIDEBAR_ROW_RADIUS_CLASS,
		SIDEBAR_SECTION_IDS,
		SIDEBAR_SECTION_INSTANT_FOLD_CLASS
	} from '#lib/chat/constants/index.ts';
	import { conversationsStore, deviceStore, groupsStore, uiStore } from '#lib/chat/stores/index.ts';
	import type { DatabaseSession, Group, MenuAction } from '#lib/chat/types/index.ts';
	import { type ConversationTreeItem, holdsOpenSession } from '#lib/chat/utils/index.ts';
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';

	interface Props {
		class?: string;
		group: Group;
		/** The group's chats, forks nested under their parents. */
		items: ConversationTreeItem[];
		/** Row renderer from the list, which owns the per-chat actions. */
		conversationRow: Snippet<[DatabaseSession, number]>;
	}

	let { class: className = '', conversationRow, group, items }: Props = $props();

	let contextMenuOpen = $state(false);
	let dropdownOpen = $state(false);
	let confirmDeleteOpen = $state(false);

	let sectionId = $derived(`${SIDEBAR_SECTION_IDS.GROUP_PREFIX}${group.id}`);
	let open = $derived(uiStore.isSidebarSectionOpen(sectionId));

	async function startChat() {
		await conversationsStore.openNewChat({ inNewTab: true });
		await conversationsStore.assignActiveConversationGroup(group.id);
	}

	async function handleDelete() {
		confirmDeleteOpen = false;
		await groupsStore.remove(group.id);
	}

	/** A chat dropped on the section joins the group, and leaves Pinned. */
	async function handleDrop(convId: string) {
		await conversationsStore.setConversationGroup(convId, group.id);
	}

	// the heading's "more actions" dropdown and its right-click menu offer the same actions
	const actions: MenuAction[] = [
		{ icon: SquarePen, label: 'New chat', onclick: () => void startChat() },
		{
			icon: Pencil,
			label: 'Rename',
			onclick: () => uiStore.openGroupDialog({ groupId: group.id }),
			separator: true
		},
		{
			icon: Trash2,
			label: 'Delete',
			onclick: () => (confirmDeleteOpen = true),
			separator: true,
			variant: 'destructive'
		}
	];
</script>

<!-- a group is a section like Pinned and Recent: its chats show here only,
     and a chat dropped anywhere on it joins the group -->
<SidebarNavigationDropZone
	class="flex min-w-0 flex-col gap-4 md:gap-0"
	holds={(convId) => items.some(({ conversation }) => conversation.id === convId)}
	onDrop={handleDrop}
	{sectionId}
>
	{#snippet heading()}
		<ContextMenuActions bind:open={contextMenuOpen} {actions}>
			<SidebarNavigationSectionHeading
				class={className}
				dragId={sectionId}
				highlighted={contextMenuOpen || dropdownOpen}
				label={group.name}
				onToggle={() => uiStore.toggleSidebarSection(sectionId)}
				{open}
			>
				{#snippet trailing()}
					<!-- shown on hover, and always on a phone, which has none -->
					<div
						class="flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/heading:opacity-100 group-hover/heading:opacity-100 {dropdownOpen ||
						deviceStore.isMobile
							? 'opacity-100'
							: ''}"
					>
						<ActionIcon
							ariaLabel="New chat in {group.name}"
							class="h-6 w-6"
							icon={Plus}
							iconSize="h-3 w-3"
							onclick={() => void startChat()}
							tooltip="New chat in group"
						/>

						<DropdownMenuActions
							bind:open={dropdownOpen}
							{actions}
							triggerIcon={MoreHorizontal}
							triggerTooltip="Group actions"
						/>
					</div>
				{/snippet}
			</SidebarNavigationSectionHeading>
		</ContextMenuActions>
	{/snippet}

	<Collapsible.Root {open}
		><Collapsible.Content
			class={holdsOpenSession(items, page.params.id)
				? SIDEBAR_SECTION_INSTANT_FOLD_CLASS
				: undefined}
		>
			<SidebarNavigationSectionRows class={className} {items} row={conversationRow} {sectionId}>
				{#snippet empty()}
					<li>
						<button
							class={[
								'w-full py-1.5 text-left text-caption text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground',
								SIDEBAR_ROW_INSET_CLASS,
								SIDEBAR_ROW_RADIUS_CLASS
							]}
							onclick={() => void startChat()}
							type="button"
						>
							Start a chat in this group
						</button>
					</li>
				{/snippet}
			</SidebarNavigationSectionRows>
		</Collapsible.Content></Collapsible.Root
	>

	<SidebarNavigationFoldedRow class={className} {items} {open} row={conversationRow} />
</SidebarNavigationDropZone>

<DialogConfirmation
	confirmText="Delete"
	description="Its chats stay in your history, outside any group."
	onCancel={() => (confirmDeleteOpen = false)}
	onConfirm={handleDelete}
	open={confirmDeleteOpen}
	title="Delete {group.name}?"
	variant="destructive"
/>
