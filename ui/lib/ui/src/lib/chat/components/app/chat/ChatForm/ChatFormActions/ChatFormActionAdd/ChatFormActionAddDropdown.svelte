<script lang="ts">
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { cn } from '@ggml-org/llama-ui/utils';
	import { Paperclip, Plus } from '@lucide/svelte';
	import {
		ChatFormActionAddPromptSubmenu,
		ChatFormActionAddToolsRow
	} from '#lib/chat/components/app/chat/index.ts';
	import { DialogPrompt } from '#lib/chat/components/app/index.ts';
	import {
		ADVANCED_ENABLED,
		ATTACHMENT_MENU_TEXT,
		attachmentTooltipText,
		CHAT_FORM_PANEL_GAP_PX,
		ICON_CLASS_DEFAULT,
		SKILL_ICON
	} from '#lib/chat/constants/index.ts';
	import { getChatFormActionsContext } from '#lib/chat/contexts/index.ts';
	import { AttachmentAction, ToolSource } from '#lib/chat/enums/index.ts';
	import { useAttachmentMenu } from '#lib/chat/hooks/use-attachment-menu.svelte.ts';
	import { useToolsPanel } from '#lib/chat/hooks/use-tools-panel.svelte.ts';
	import { agentMode } from '#lib/chat/stores/agent-mode.svelte.ts';
	import { promptsStore, toolsStore } from '#lib/chat/stores/index.ts';
	import { chatFormCardAnchor } from '#lib/chat/utils/index.ts';

	interface Props {
		class?: string;
	}

	let { class: className = '' }: Props = $props();

	const chatFormActions = getChatFormActionsContext();
	const toolsPanel = useToolsPanel();

	let dropdownOpen = $state(false);

	let triggerRef = $state<HTMLElement | null>(null);
	// the + sits in the chat form's card: its menu opens clear of the card
	const cardAnchor = $derived(dropdownOpen ? chatFormCardAnchor(triggerRef) : null);
	// The system message action moves focus to the message editor, so the menu
	// must not restore focus to the trigger on close
	let suppressCloseAutoFocus = false;
	let isPromptDialogOpen = $state(false);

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

	// without the Library, which comes with the advanced build, the prompts are the MCP servers'
	let hasPrompts = $derived(ADVANCED_ENABLED || toolsStore.isSourceEnabled(ToolSource.MCP));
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
						<span class="sr-only">{attachmentTooltipText(agentMode.enabled, false)}</span>

						<Plus class={ICON_CLASS_DEFAULT} />
					</DropdownMenu.Trigger>
				{/snippet}
			</Tooltip.Trigger>

			<Tooltip.Content>
				<p>{attachmentTooltipText(agentMode.enabled, false)}</p>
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

					{#if attachmentMenu.supportedModalities.length > 0}
						<span class="flex items-center gap-0.75 text-muted-foreground">
							{#each attachmentMenu.supportedModalities as modality (modality.label)}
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

			<!-- opens the picker `/skill` does, while a source offers skills -->
			{#if chatFormActions.onSkillClick}
				<DropdownMenu.Item
					class="flex cursor-pointer items-center gap-2"
					onclick={() => {
						// the picker's input takes the focus, not the menu's trigger
						suppressCloseAutoFocus = true;
						chatFormActions.onSkillClick?.();
					}}
				>
					<SKILL_ICON class={ICON_CLASS_DEFAULT} />

					<span>{ATTACHMENT_MENU_TEXT.USE_SKILL}</span>
				</DropdownMenu.Item>
			{/if}

			<!-- the prompts of every source, each to send in the message or to make the system
			     message of; always here while there are any, as a prompt is not only a system message.
			     A new one goes to the Library -->
			{#if hasPrompts}
				<ChatFormActionAddPromptSubmenu
					onCreateNew={ADVANCED_ENABLED
						? () => {
								// the dialog takes the focus, not the menu's trigger
								suppressCloseAutoFocus = true;
								isPromptDialogOpen = true;
							}
						: undefined}
					onPromptUse={() => (suppressCloseAutoFocus = true)}
				/>
			{/if}

			<!-- what the chat can call: every tool, the MCP servers' too, whether or not the side
			     panel shows the Environment card. The servers themselves are a click away in the
			     sidebar; the Computer is on with `--agent`, and a chat switches its tools off here -->
			{#if agentMode.enabled}
				<ChatFormActionAddToolsRow
					onTools={() => {
						// the panel takes the focus, not the menu's trigger
						suppressCloseAutoFocus = true;
						chatFormActions.onToolsClick?.();
					}}
				/>
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>

<!-- outside the menu, which is gone by the time the dialog opens -->
<DialogPrompt bind:open={isPromptDialogOpen} onSave={(draft) => void promptsStore.add(draft)} />
