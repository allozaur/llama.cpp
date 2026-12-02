<script lang="ts">
	import { Checkbox } from '@ggml-org/llama-ui/ui/checkbox';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Label } from '@ggml-org/llama-ui/ui/label';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { ArrowRight, Copy, Edit, Ellipsis, GitBranch, RefreshCw, Trash2 } from '@lucide/svelte';
	import {
		ActionIcon,
		ChatMessageActionIconsBranchingControls,
		DialogConfirmation,
		DropdownMenuActions
	} from '#lib/components/app/index.ts';
	import { SHARE_ACTION } from '#lib/constants/index.ts';
	import { getChatMessageActionsContext, getChatMessageEditContext } from '#lib/contexts/index.ts';
	import { conversationsStore } from '#lib/stores/index.ts';
	import type { MenuAction } from '#lib/types/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		justify: 'start' | 'end';
		actionsPosition: 'left' | 'right';
		onRegenerate?: () => void;
		onContinue?: () => void;
		showRawOutputSwitch?: boolean;
		rawOutputEnabled?: boolean;
		onRawOutputToggle?: (enabled: boolean) => void;
	}

	// Under a message the actions are furniture: a size down from a button, quiet until the pointer
	// arrives, and a little further apart now that they carry no fill to separate them.
	const ACTION_ICON_PROPS = { class: 'size-5 text-muted-foreground hover:text-foreground' };

	let {
		actionsPosition,
		justify,
		onContinue,
		onRawOutputToggle,
		onRegenerate,
		rawOutputEnabled = false,
		showRawOutputSwitch = false
	}: Props = $props();

	const messageActions = getChatMessageActionsContext();
	const editCtx = getChatMessageEditContext();

	const MORE_ACTIONS_LABEL = 'More actions';
	// the menu's trigger, drawn as one of the row's icons: their size, and no fill of its own
	const MORE_ACTIONS_TRIGGER_CLASS =
		'size-5! text-muted-foreground hover:bg-transparent! hover:text-foreground focus:bg-transparent! data-[state=open]:bg-transparent! data-[state=open]:text-foreground';
	const MORE_ACTIONS_ICON_CLASS = 'size-icon-md';

	// what a message is asked less often than to be copied, edited or answered again
	const moreActions = $derived.by(() => {
		const actions: MenuAction[] = [];

		if (onContinue) actions.push({ icon: ArrowRight, label: 'Continue', onclick: onContinue });

		if (messageActions.forkConversation) {
			actions.push({
				icon: GitBranch,
				label: 'Fork conversation',
				onclick: () => messageActions.setShowForkDialog(true)
			});
		}

		if (messageActions.share) {
			actions.push({
				icon: SHARE_ACTION.icon,
				label: SHARE_ACTION.label,
				onclick: messageActions.share
			});
		}

		actions.push({
			icon: Trash2,
			label: 'Delete',
			onclick: messageActions.requestDelete,
			separator: true,
			variant: 'destructive'
		});

		return actions;
	});

	let forkName = $state('');
	let forkIncludeAttachments = $state(true);

	function handleConfirmDelete() {
		messageActions.confirmDelete();
		messageActions.setShowDeleteDialog(false);
	}

	// fills the fork form each time the dialog opens, from the icon or the
	// message's context menu
	$effect(() => {
		if (!messageActions.showForkDialog) return;

		untrack(() => {
			forkName = `Fork of ${conversationsStore.activeConversation?.title ?? 'Conversation'}`;
			forkIncludeAttachments = true;
		});
	});

	function handleConfirmFork() {
		messageActions.forkConversation?.({
			includeAttachments: forkIncludeAttachments,
			name: forkName.trim()
		});
		messageActions.setShowForkDialog(false);
	}
</script>

<div class="relative {justify === 'start' ? 'mt-2' : ''} flex h-6 items-center justify-between">
	<div
		class="{actionsPosition === 'left'
			? 'left-0'
			: 'right-0'} flex items-center gap-2.5 opacity-100 transition-opacity"
	>
		{#if messageActions.siblingInfo && messageActions.siblingInfo.totalSiblings > 1}
			<ChatMessageActionIconsBranchingControls />
		{/if}

		<div
			class="pointer-events-auto inset-0 flex items-center gap-2.5 opacity-100 transition-all duration-150"
		>
			<ActionIcon {...ACTION_ICON_PROPS} icon={Copy} onclick={messageActions.copy} tooltip="Copy" />

			<ActionIcon {...ACTION_ICON_PROPS} icon={Edit} onclick={editCtx.startEdit} tooltip="Edit" />

			{#if onRegenerate}
				<ActionIcon
					{...ACTION_ICON_PROPS}
					icon={RefreshCw}
					onclick={() => onRegenerate()}
					tooltip="Regenerate"
				/>
			{/if}

			<!-- the rarer actions wait behind the three dots: a menu, or a drawer on a phone -->
			<DropdownMenuActions
				actions={moreActions}
				align={actionsPosition === 'left' ? 'start' : 'end'}
				triggerClass={MORE_ACTIONS_TRIGGER_CLASS}
				triggerIcon={Ellipsis}
				triggerIconClass={MORE_ACTIONS_ICON_CLASS}
				triggerTooltip={MORE_ACTIONS_LABEL}
			/>
		</div>
	</div>

	{#if showRawOutputSwitch}
		<div class="flex items-center gap-2">
			<span class="text-caption text-muted-foreground">Show raw output</span>

			<Switch
				checked={rawOutputEnabled}
				onCheckedChange={(checked) => onRawOutputToggle?.(checked)}
			/>
		</div>
	{/if}
</div>

<DialogConfirmation
	cancelText="Cancel"
	confirmText={messageActions.deletionInfo && messageActions.deletionInfo.totalCount > 1
		? `Delete ${messageActions.deletionInfo.totalCount} Messages`
		: 'Delete'}
	description={messageActions.deletionInfo && messageActions.deletionInfo.totalCount > 1
		? `This will delete ${messageActions.deletionInfo.totalCount} messages including: ${messageActions.deletionInfo.userMessages} user message${messageActions.deletionInfo.userMessages > 1 ? 's' : ''} and ${messageActions.deletionInfo.assistantMessages} assistant response${messageActions.deletionInfo.assistantMessages > 1 ? 's' : ''}. All messages in this branch and their responses will be permanently removed. This action cannot be undone.`
		: 'Are you sure you want to delete this message? This action cannot be undone.'}
	icon={Trash2}
	onCancel={() => messageActions.setShowDeleteDialog(false)}
	onConfirm={handleConfirmDelete}
	open={messageActions.showDeleteDialog}
	title="Delete Message"
	variant="destructive"
/>

<DialogConfirmation
	cancelText="Cancel"
	confirmText="Fork"
	description="Create a new conversation branching from this message."
	icon={GitBranch}
	onCancel={() => messageActions.setShowForkDialog(false)}
	onConfirm={handleConfirmFork}
	open={messageActions.showForkDialog}
	title="Fork Conversation"
>
	<div class="flex flex-col gap-4 py-2">
		<div class="flex flex-col gap-2">
			<Label for="fork-name">Title</Label>

			<Input
				bind:value={forkName}
				class="text-foreground"
				id="fork-name"
				placeholder="Enter fork name"
				type="text"
			/>
		</div>

		<div class="flex items-center gap-2">
			<Checkbox
				checked={forkIncludeAttachments}
				id="fork-attachments"
				onCheckedChange={(checked) => {
					forkIncludeAttachments = checked === true;
				}}
			/>

			<Label class="cursor-pointer text-body-sm font-normal" for="fork-attachments">
				Include all attachments
			</Label>
		</div>
	</div>
</DialogConfirmation>
