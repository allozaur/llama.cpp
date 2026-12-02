<script lang="ts">
	import ChatFormActionAddMcpServersSubmenu from './ChatFormActionAddMcpServersSubmenu.svelte';
	import ChatFormActionAddToolsRow from './ChatFormActionAddToolsRow.svelte';
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { cn } from '@ggml-org/llama-ui/utils';
	import { MessageSquare, Paperclip, Plus } from '@lucide/svelte';
	import {
		ATTACHMENT_FILE_ITEMS,
		ATTACHMENT_MENU_TEXT,
		ATTACHMENT_MODALITY_TEXT,
		attachmentTooltipText,
		CHAT_FORM_PANEL_GAP_PX,
		ICON_CLASS_DEFAULT,
		MODALITY_ICONS
	} from '#lib/constants/index.ts';
	import { getChatFormActionsContext } from '#lib/contexts/index.ts';
	import {
		AttachmentAction,
		AttachmentItemEnabledWhen,
		ChatSidePanel,
		ModelModality
	} from '#lib/enums/index.ts';
	import { useAttachmentMenu } from '#lib/hooks/use-attachment-menu.svelte.ts';
	import { isChatSidePanelInSight } from '#lib/hooks/use-chat-side-panel-cards.svelte.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { toolsStore } from '#lib/stores/index.ts';
	import { chatFormCardAnchor } from '#lib/utils/index.ts';
	import type { Component } from 'svelte';

	interface Props {
		class?: string;
	}

	let { class: className = '' }: Props = $props();

	const chatFormActions = getChatFormActionsContext();
	const toolsPanel = useToolsPanel();

	// MCP servers in the menu: the Enable MCP setting, on by default
	const mcpServersEnabled = $derived(
		agenticMode.enabled && toolsStore.areMcpServersEnabled
	);

	let dropdownOpen = $state(false);

	let triggerRef = $state<HTMLElement | null>(null);
	// the + sits in the chat form's card: its menu opens clear of the card
	const cardAnchor = $derived(dropdownOpen ? chatFormCardAnchor(triggerRef) : null);
	// The system message action moves focus to the message editor, so the menu
	// must not restore focus to the trigger on close
	let suppressCloseAutoFocus = false;

	const attachmentMenu = useAttachmentMenu(
		() => ({
			hasAudioModality: chatFormActions.hasAudioModality,
			hasVideoModality: chatFormActions.hasVideoModality,
			hasVisionModality: chatFormActions.hasVisionModality
		}),
		() => ({
			onFileUpload: chatFormActions.onFileUpload,
			onSystemPromptClick: chatFormActions.onSystemPromptClick
		}),
		() => {
			dropdownOpen = false;
		}
	);

	const FILE_MODALITY_ICONS: Record<string, { icon: Component; label: string }> = {
		[AttachmentItemEnabledWhen.HAS_AUDIO_MODALITY]: {
			icon: MODALITY_ICONS[ModelModality.AUDIO],
			label: ATTACHMENT_MODALITY_TEXT[AttachmentItemEnabledWhen.HAS_AUDIO_MODALITY]
		},
		[AttachmentItemEnabledWhen.HAS_VIDEO_MODALITY]: {
			icon: MODALITY_ICONS[ModelModality.VIDEO],
			label: ATTACHMENT_MODALITY_TEXT[AttachmentItemEnabledWhen.HAS_VIDEO_MODALITY]
		},
		[AttachmentItemEnabledWhen.HAS_VISION_MODALITY]: {
			icon: MODALITY_ICONS[ModelModality.VISION],
			label: ATTACHMENT_MODALITY_TEXT[AttachmentItemEnabledWhen.HAS_VISION_MODALITY]
		}
	};

	const supportedModalities = $derived.by(() =>
		ATTACHMENT_FILE_ITEMS.filter((item) => attachmentMenu.isItemEnabled(item.enabledWhen))
			.map((item) => FILE_MODALITY_ICONS[item.enabledWhen ?? ''])
			.filter((modality) => modality !== undefined)
	);
</script>

<div class="flex items-center gap-1 {className}">
	<DropdownMenu.Root
		bind:open={dropdownOpen}
		onOpenChange={(open) => {
			if (!open) return;

			chatFormActions.onAddMenuOpen?.();
			// look for the MCP servers' tools again: one added since may not be connected yet
			toolsPanel.handleOpen();
		}}
	>
		<!-- ignoreNonKeyboardFocus prevents the tooltip from flashing when the
		     menu closes and focus returns to the trigger -->
		<Tooltip.Root ignoreNonKeyboardFocus>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<DropdownMenu.Trigger
						{...props}
						bind:ref={triggerRef}
						class={cn(
							// ghost brings no fill of its own for the muted composer surface to fight over
							buttonVariants({ variant: 'ghost' }),
							'file-upload-button matte-key size-8 [--button-shadow:var(--elevation-key)] cursor-pointer rounded-full bg-background p-0 dark:bg-muted-foreground/15'
						)}
						disabled={chatFormActions.disabled}
					>
						<span class="sr-only"
							>{attachmentTooltipText(agenticMode.fromServer, mcpServersEnabled)}</span
						>

						<Plus class={ICON_CLASS_DEFAULT} />
					</DropdownMenu.Trigger>
				{/snippet}
			</Tooltip.Trigger>

			<Tooltip.Content>
				<p>{attachmentTooltipText(agenticMode.fromServer, mcpServersEnabled)}</p>
			</Tooltip.Content>
		</Tooltip.Root>

		<DropdownMenu.Content
			align="start"
			class="w-52"
			customAnchor={cardAnchor}
			onCloseAutoFocus={(e) => {
				if (suppressCloseAutoFocus) {
					suppressCloseAutoFocus = false;
					e.preventDefault();
				}
			}}
			sideOffset={cardAnchor ? CHAT_FORM_PANEL_GAP_PX : undefined}
		>
			<DropdownMenu.Item
				class="flex cursor-pointer items-center gap-2"
				onclick={() => attachmentMenu.callbacks[AttachmentAction.FILE_UPLOAD]()}
			>
				<Paperclip class={ICON_CLASS_DEFAULT} />

				<span class="flex min-w-0 items-center gap-2">
					<span>{ATTACHMENT_MENU_TEXT.ADD_FILES}</span>

					{#if supportedModalities.length > 0}
						<span class="flex items-center gap-0.75 text-muted-foreground">
							{#each supportedModalities as modality (modality.label)}
								<Tooltip.Root>
									<Tooltip.Trigger>
										<modality.icon class="size-2.75" />
									</Tooltip.Trigger>

									<Tooltip.Content>
										<p>{modality.label}</p>
									</Tooltip.Content>
								</Tooltip.Root>
							{/each}
						</span>
					{/if}
				</span>
			</DropdownMenu.Item>

			<!-- a session whose side panel shows a card for it leaves the row out: the system message,
			     the tools (the Environment card's) and the MCP servers are set there. Hide the card,
			     fold it or close the panel, or leave it with nothing to show, and the row is back -->
			{#if !isChatSidePanelInSight(ChatSidePanel.SYSTEM_MESSAGE)}
				<DropdownMenu.Item
					class="flex cursor-pointer items-center gap-2"
					onclick={() => {
						suppressCloseAutoFocus = true;
						chatFormActions.onSystemPromptClick?.();
					}}
				>
					<MessageSquare class={ICON_CLASS_DEFAULT} />

					<span>{ATTACHMENT_MENU_TEXT.SYSTEM_MESSAGE}</span>
				</DropdownMenu.Item>
			{/if}

			<!-- what the chat can call, and last among what the menu offers: every tool, then the
			     MCP servers a tool reaches through. The Computer is on with `--agent`; a chat switches
			     its tools off in Tools -->
			{#if agenticMode.enabled && !isChatSidePanelInSight(ChatSidePanel.ENVIRONMENT)}
				<ChatFormActionAddToolsRow
					onTools={() => {
						// the panel takes the focus, not the menu's trigger
						suppressCloseAutoFocus = true;
						chatFormActions.onToolsClick?.();
					}}
				/>
			{/if}

			{#if mcpServersEnabled && !isChatSidePanelInSight(ChatSidePanel.MCP_SERVERS)}
				<ChatFormActionAddMcpServersSubmenu />
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>
