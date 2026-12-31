<script lang="ts">
	import { MAX_SIDEBAR_DEPTH, nestedSection } from './sidebar-rows';
	import { Checkbox } from '@ggml-org/llama-ui/ui/checkbox';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { ChevronDown, Folder, GitBranch, Loader2, MoreHorizontal, Square } from '@lucide/svelte';
	import {
		ContextMenuActions,
		ConversationActions,
		DropdownMenuActions
	} from '#lib/components/app/index.ts';
	import { TruncatedText } from '#lib/components/app/index.ts';
	import {
		AGENT_SESSION_ROW_LABEL,
		AGENT_SESSION_UNREACHABLE_LABEL,
		FORK_TREE_DEPTH_PADDING,
		ICON_CLASS_DEFAULT,
		LOCAL_ENVIRONMENT,
		ROW_LONG_PRESS_MS,
		SIDEBAR_ROW_HOVER_CLASS,
		SUBSESSION_TREE_DEPTH_PADDING,
		UI_DATA_ATTRS
	} from '#lib/constants/index.ts';
	import { useLongPress } from '#lib/hooks/use-long-press.svelte.ts';
	import { RouterService } from '#lib/services/router.service.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { environmentSessions } from '#lib/stores/environment-sessions.svelte.ts';
	import {
		chatStore,
		deviceStore,
		settingsStore,
		sidebarDragStore,
		tabsStore,
		uiStore
	} from '#lib/stores/index.ts';
	import type { MenuAction } from '#lib/types/index.ts';
	import { hapticTap } from '#lib/utils/index.ts';
	import { onMount, tick } from 'svelte';

	interface Props {
		isActive?: boolean;
		depth?: number;
		conversation: DatabaseConversation;
		/** Name of the folder the chat works in. */
		folder?: string;
		hasChildren?: boolean;
		isSelectionMode?: boolean;
		isSelected?: boolean;
		lines?: number[];
		onSelect?: (id: string) => void;
		onStop?: (id: string) => void;
		onToggleSelect?: (id: string) => void;
		onEnterSelectionMode?: (id: string) => void;
		onSelectionClick?: (id: string, options: { shiftKey: boolean }) => void;
		onRowMouseDown?: (id: string, event: MouseEvent) => void;
		/** What the chat is about, as its agent last wrote it. */
		summary?: string;
	}

	let {
		conversation,
		depth = 0,
		folder,
		hasChildren = false,
		isActive = false,
		isSelected = false,
		isSelectionMode = false,
		lines = [],
		onEnterSelectionMode,
		onRowMouseDown,
		onSelect,
		onSelectionClick,
		onStop,
		onToggleSelect,
		summary
	}: Props = $props();

	// a session with no environment runs on the app's own server
	const environment = $derived(
		conversation.server ? (conversation.environment ?? LOCAL_ENVIRONMENT) : null
	);
	const machine = $derived(
		environment === LOCAL_ENVIRONMENT
			? agentServers.homeName || agentServers.homeLabel
			: agentServers.nameOf(environment ?? LOCAL_ENVIRONMENT)
	);
	const isUnreachable = $derived(
		environment !== null && environmentSessions.isUnreachable(environment)
	);

	const machineLabel = $derived(
		isUnreachable ? AGENT_SESSION_UNREACHABLE_LABEL(machine) : AGENT_SESSION_ROW_LABEL(machine)
	);
	let renderActionsDropdown = $state(false);
	let dropdownOpen = $state(false);
	let contextMenuOpen = $state(false);
	let rowElement = $state<HTMLButtonElement | null>(null);

	// a phone has no three-dot trigger: holding the row opens its menu, anchored to the row
	const longPress = useLongPress({
		enabled: () => deviceStore.isMobile && !isSelectionMode,
		onLongPress: openHoldMenu
	});

	// the hold itself taps the haptic engine
	async function openHoldMenu() {
		renderActionsDropdown = true;
		await tick();
		dropdownOpen = true;
	}

	let isLoading = $derived(chatStore.getAllLoadingChats().includes(conversation.id));
	let isLanding = $derived(sidebarDragStore.landingConvId === conversation.id);
	const section = $derived(nestedSection(conversation.id));
	const expanded = $derived(uiStore.isSidebarSectionOpen(section));
	const toggleLabel = $derived(expanded ? 'Hide nested sessions' : 'Show nested sessions');
	let isSubsession = $derived(Boolean(conversation.parentSessionId));
	let parentConversationId = $derived(
		conversation.parentSessionId ?? conversation.forkedFromConversationId
	);
	const level = $derived(Math.min(depth, MAX_SIDEBAR_DEPTH));
	let indentPaddingPx = $derived(
		level * (isSubsession ? SUBSESSION_TREE_DEPTH_PADDING : FORK_TREE_DEPTH_PADDING)
	);

	// the row's own controls (the fork link, stop, its menu) keep their press
	function handlePointerDown(event: PointerEvent) {
		if (isSelectionMode) return;

		const control = (event.target as Element).closest(
			'a, button, [role="button"], [data-slot$="-trigger"]'
		);

		if (control && control !== event.currentTarget) return;

		sidebarDragStore.pressConversation(event, conversation.id);
	}

	function toggleChildren(event: Event) {
		event.preventDefault();
		event.stopPropagation();
		uiStore.toggleSidebarSection(section);
	}

	function handleStop(event: Event) {
		event.stopPropagation();
		onStop?.(conversation.id);
	}

	let canOpenInNewTab = $derived(Boolean(settingsStore.config.conversationTabs));

	function openInNewTab() {
		void tabsStore.openInNewTab(conversation.id);
	}

	// middle-click opens a background tab, like a link in a browser
	function handleAuxClick(event: MouseEvent) {
		if (event.button !== 1 || isSelectionMode || !canOpenInNewTab) return;

		event.preventDefault();
		openInNewTab();
	}

	function handleEnterSelectionMode() {
		onEnterSelectionMode?.(conversation.id);
	}

	function handleGlobalEditEvent(event: Event) {
		const customEvent = event as CustomEvent<{ conversationId: string }>;

		if (customEvent.detail.conversationId === conversation.id && isActive) {
			uiStore.openConversationRename(conversation.id);
		}
	}

	function handleMouseLeave() {
		if (!dropdownOpen) {
			renderActionsDropdown = false;
		}
	}

	function handleMouseOver() {
		if (isSelectionMode) return;

		renderActionsDropdown = true;
	}

	function handleSelect(event: MouseEvent) {
		if (isSelectionMode) {
			onSelectionClick?.(conversation.id, { shiftKey: event.shiftKey });
		} else if ((event.metaKey || event.ctrlKey) && canOpenInNewTab) {
			openInNewTab();
		} else {
			if (deviceStore.isMobile) hapticTap();

			onSelect?.(conversation.id);
		}
	}

	function handleCheckboxClick(event: MouseEvent) {
		event.stopPropagation();

		if (isSelectionMode) {
			onSelectionClick?.(conversation.id, { shiftKey: event.shiftKey });
		} else {
			onToggleSelect?.(conversation.id);
		}
	}

	function handleRowMouseDown(event: MouseEvent) {
		onRowMouseDown?.(conversation.id, event);
	}

	function handleCheckboxKeydown(event: KeyboardEvent) {
		if (event.key !== ' ' && event.key !== 'Enter') return;

		event.stopPropagation();
		event.preventDefault();

		if (isSelectionMode) {
			onSelectionClick?.(conversation.id, { shiftKey: event.shiftKey });
		} else {
			onToggleSelect?.(conversation.id);
		}
	}

	$effect(() => {
		if (!dropdownOpen) {
			renderActionsDropdown = false;
		}
	});

	onMount(() => {
		document.addEventListener('edit-active-conversation', handleGlobalEditEvent as EventListener);

		return () => {
			document.removeEventListener(
				'edit-active-conversation',
				handleGlobalEditEvent as EventListener
			);
		};
	});
</script>

<ConversationActions
	{conversation}
	{isActive}
	onEnterSelectionMode={onEnterSelectionMode ? handleEnterSelectionMode : undefined}
>
	{#snippet children(actions)}
		{@render row(actions)}
	{/snippet}
</ConversationActions>

{#snippet row(actions: MenuAction[])}
	<ContextMenuActions bind:open={contextMenuOpen} {actions} disabled={isSelectionMode}>
		<button
			bind:this={rowElement}
			style:--row-hold-ms="{ROW_LONG_PRESS_MS}ms"
			class={[
				// the highlight follows the pointer at once, however fast it moves: only a held row eases
				'group relative flex min-h-9 w-full cursor-pointer items-center justify-between space-x-3 rounded-lg px-2 py-1.5 text-left select-none [-webkit-touch-callout:none] transition-[scale] hover:text-foreground max-md:min-h-12 max-md:rounded-2xl max-md:px-3.5 max-md:py-3 md:min-h-8 md:px-(--sidebar-row-padding)',
				SIDEBAR_ROW_HOVER_CLASS,
				summary && 'md:py-2',
				isLanding && 'invisible',
				'text-foreground',
				isActive && 'selected-row-surface',
				contextMenuOpen && 'bg-foreground/10',
				isSelected && 'bg-primary/10 hover:bg-primary/15',
				isSelectionMode && 'is-selection-mode',
				// the row sinks while a finger holds it, and stays lit while its menu is open
				longPress.isPressing && 'scale-97 bg-foreground/10 duration-(--row-hold-ms) ease-out',
				deviceStore.isMobile && dropdownOpen && 'bg-foreground/10'
			]}
			data-session-parent={conversation.parentSessionId}
			{...{
				[UI_DATA_ATTRS.CONVERSATION_DEPTH]: depth,
				[UI_DATA_ATTRS.CONVERSATION_ROW]: conversation.id
			}}
			onauxclick={handleAuxClick}
			onclick={(e) => handleSelect(e)}
			onclickcapture={longPress.handleClickCapture}
			oncontextmenu={longPress.handleContextMenu}
			ondragstart={(e) => e.preventDefault()}
			onfocusin={handleMouseOver}
			onfocusout={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
					handleMouseLeave();
				}
			}}
			onmousedown={(e) => handleRowMouseDown(e)}
			onmouseleave={handleMouseLeave}
			onmouseover={handleMouseOver}
			onpointercancel={longPress.handlePointerEnd}
			onpointerdown={(e) => {
				// a mouse drags the row, a finger holds it for its menu
				handlePointerDown(e);
				longPress.handlePointerDown(e);
			}}
			onpointermove={longPress.handlePointerMove}
			onpointerup={longPress.handlePointerEnd}
		>
			<div style:padding-left="{indentPaddingPx}px" class="flex min-w-0 flex-1 items-center gap-2">
				{#if isSelectionMode}
					<div
						aria-checked={isSelected}
						aria-label={isSelected
							? `Deselect ${conversation.name}`
							: `Select ${conversation.name}`}
						class="shrink-0"
						onclick={(e) => handleCheckboxClick(e)}
						onkeydown={handleCheckboxKeydown}
						role="checkbox"
						tabindex="-1"
					>
						<Checkbox
							aria-label={isSelected
								? `Deselect ${conversation.name}`
								: `Select ${conversation.name}`}
							checked={isSelected}
						/>
					</div>
				{/if}

				<div class="flex min-w-0 flex-1 flex-col gap-1">
					{#each lines as line (line)}
						<span
							style:margin-left="calc({line * SUBSESSION_TREE_DEPTH_PADDING - indentPaddingPx}px -
							0.5rem)"
							aria-hidden="true"
							class="session-branch-line pointer-events-none absolute inset-y-0 border-l"
						></span>
					{/each}

					<div class="flex min-w-0 items-center gap-2">
						{#if depth > 0 && parentConversationId}
							<Tooltip.Root>
								<Tooltip.Trigger>
									<!-- prevent another nested button element -->
									{#snippet child({ props })}
										<a
											{...props}
											aria-label={isSubsession ? 'Go to parent session' : 'See parent conversation'}
											class={isSubsession
												? 'relative -ml-4 w-4 shrink-0 self-stretch'
												: 'flex shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground'}
											href={RouterService.chat(parentConversationId)}
										>
											{#if isSubsession}
												<span
													aria-hidden="true"
													class={[
														'session-branch-line absolute right-0 bottom-1/2 w-2 rounded-bl-md border-b border-l transition-colors hover:border-muted-foreground',
														lines.includes(level)
															? 'h-2'
															: ['max-md:-top-3', summary ? 'md:-top-2' : 'md:-top-1.5']
													]}
												></span>
											{:else}
												<GitBranch class="h-3.5 w-3.5" />
											{/if}
										</a>
									{/snippet}
								</Tooltip.Trigger>

								<Tooltip.Content>
									<p>{isSubsession ? 'Go to parent session' : 'See parent conversation'}</p>
								</Tooltip.Content>
							</Tooltip.Root>
						{/if}

						{#if isLoading}
							<Tooltip.Root>
								<Tooltip.Trigger>
									<div
										aria-label="Stop generation"
										class="stop-button flex {ICON_CLASS_DEFAULT} shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
										onclick={handleStop}
										onkeydown={(e) => e.key === 'Enter' && handleStop(e)}
										role="button"
										tabindex="0"
									>
										<Loader2 class="loading-icon h-3.5 w-3.5 animate-spin" />

										<Square class="stop-icon hidden h-3 w-3 fill-current text-destructive" />
									</div>
								</Tooltip.Trigger>

								<Tooltip.Content>
									<p>Stop generation</p>
								</Tooltip.Content>
							</Tooltip.Root>
						{/if}

						{#if environment !== null}
							<span class="sr-only">{machineLabel}</span>
						{/if}

						<div class="flex min-w-0 flex-1 items-center gap-1">
							<TruncatedText
								class="text-body-sm max-md:text-body"
								showTooltip={false}
								text={conversation.name}
							/>

							{#if hasChildren && !isSelectionMode}
								<Tooltip.Root>
									<Tooltip.Trigger>
										{#snippet child({ props })}
											<span
												{...props}
												aria-expanded={expanded}
												aria-label={toggleLabel}
												class="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground max-md:-my-1 max-md:size-7"
												onclick={toggleChildren}
												onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && toggleChildren(e)}
												role="button"
												tabindex="0"
											>
												<ChevronDown
													aria-hidden="true"
													class={['size-3.5 transition-transform', !expanded && '-rotate-90']}
												/>
											</span>
										{/snippet}
									</Tooltip.Trigger>

									<Tooltip.Content>{toggleLabel}</Tooltip.Content>
								</Tooltip.Root>
							{/if}
						</div>

						{#if isUnreachable}
							<span class="shrink-0 text-caption text-muted-foreground">Offline</span>
						{/if}

						{#if folder}
							<span
								class="flex max-w-2/5 shrink-0 items-center gap-1 text-body-sm text-muted-foreground max-md:text-body"
							>
								{#if environment === null}
									<Folder aria-hidden="true" class="size-3.5 shrink-0" />
								{/if}

								<span class="truncate">{folder}</span>
							</span>
						{/if}

						{#if !isSelectionMode && renderActionsDropdown}
							<!-- on the title's line, so the line under it keeps its whole width. A phone opens the menu by holding the row, so it shows no trigger. The trigger is taller than the row's line of text: the negative margin keeps the row's height when it mounts -->
							<div class="actions -my-0.5 flex shrink-0 items-center" hidden={deviceStore.isMobile}>
								<DropdownMenuActions
									bind:open={dropdownOpen}
									{actions}
									anchor={deviceStore.isMobile ? rowElement : null}
									triggerIcon={MoreHorizontal}
									triggerTooltip="More actions"
								/>
							</div>
						{/if}
					</div>

					{#if summary}
						<span class="min-h-4 min-w-0 truncate text-caption leading-4 text-muted-foreground">
							{summary}
						</span>
					{/if}
				</div>
			</div>
		</button>
	</ContextMenuActions>
{/snippet}

<style>
	/* Both strokes use an opaque color so their join stays even. */
	.session-branch-line {
		border-color: color-mix(in srgb, var(--fg-default) 21%, var(--sidebar-reveal-tint));
	}

	button {
		&.is-selection-mode :global([data-slot='dropdown-menu-trigger']) {
			display: none !important;
		}

		.stop-button {
			:global(.stop-icon) {
				display: none;
			}

			:global(.loading-icon) {
				display: block;
			}
		}
	}

	/* the row's menu waits for a hover where there is one; a touch screen shows it all along */
	@media (hover: hover) and (pointer: fine) {
		button :global([data-slot='dropdown-menu-trigger']:not([data-state='open'])) {
			opacity: 0;
		}

		button:is(:hover, :focus-within) :global([data-slot='dropdown-menu-trigger']) {
			opacity: 1;
		}

		button:hover {
			.stop-button {
				:global(.stop-icon) {
					display: block;
				}

				:global(.loading-icon) {
					display: none;
				}
			}
		}
	}
</style>
