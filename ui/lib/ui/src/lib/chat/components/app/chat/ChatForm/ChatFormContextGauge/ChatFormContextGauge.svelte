<script lang="ts">
	import ContextGaugeDial from './ContextGaugeDial.svelte';
	import ContextGaugePanel from './ContextGaugePanel.svelte';
	import { gaugePopup, gaugePopupToggle } from './gauge-popup.svelte';
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as Popover from '@ggml-org/llama-ui/ui/popover';
	import { cn } from '@ggml-org/llama-ui/utils';
	import GlassKey from '#lib/chat/components/app/actions/GlassKey.svelte';
	import ChatScreenSidePanelGrip from '#lib/chat/components/app/chat/ChatScreen/ChatScreenSidePanelGrip.svelte';
	import { CHAT_FORM_PANEL_GAP_PX } from '#lib/chat/constants/index.ts';
	import { ChatSidePanel } from '#lib/chat/enums/index.ts';
	import { useContextGauge } from '#lib/chat/hooks/use-context-gauge.svelte.ts';
	import {
		chatSidePanelStore,
		chatStore,
		conversationsStore,
		deviceStore
	} from '#lib/chat/stores/index.ts';
	import { chatFormCardAnchor } from '#lib/chat/utils/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		/** Sizes and places the trigger. */
		class?: string;
		/** Draws the dial as the icon of a phone's corner key, matching the menu key's glyph. */
		corner?: boolean;
	}

	let { class: className = '', corner = false }: Props = $props();

	const gauge = useContextGauge();

	/** The gap to the dial where it sits under the chat form. */
	const DIAL_SIDE_OFFSET = 8;

	let triggerRef = $state<HTMLElement | null>(null);
	// inside the chat form's card the panel opens clear of the card
	const cardAnchor = $derived(gaugePopup.open ? chatFormCardAnchor(triggerRef) : null);

	$effect(() => {
		const conv = conversationsStore.activeConversation;

		untrack(() => chatStore.processing.setActiveConversation(conv?.id ?? null));
	});

	$effect(() => {
		const conv = conversationsStore.activeConversation;
		const messages = conversationsStore.activeMessages as DatabaseMessage[];

		if (!conv) return;

		if (chatStore.isLoading || chatStore.isStreaming()) return;

		if (messages.length === 0) {
			untrack(() => chatStore.processing.setState(conv.id, null));

			return;
		}

		untrack(() => chatStore.processing.restoreFromMessages(messages, conv.id));
	});

	$effect(() => {
		gauge.startMonitoring();
	});

	// how far the grip has carried the popover from under the dial
	let carried = $state({ x: 0, y: 0 });
	const isCarried = $derived(chatSidePanelStore.drag?.panel === ChatSidePanel.CONTEXT);
	// the breakdown is beside the chat already: the dial stays a reading and opens nothing over it
	const isDocked = $derived(chatSidePanelStore.isDocked(ChatSidePanel.CONTEXT));

	// a popover dropped at the side closes where it was let go; the next one opens under the dial
	$effect.pre(() => {
		if (gaugePopup.open) carried = { x: 0, y: 0 };
	});
</script>

{#snippet dial(size: 'sm' | 'md' | 'key')}
	<!-- the dial spins its own arc while the model loads: the popover shows its progress -->
	<ContextGaugeDial
		level={gauge.colorLevel}
		loading={gauge.isActiveModelLoading}
		percent={gauge.contextPercent}
		{size}
	/>
{/snippet}

<!-- a phone's tap opens the drawer the chat form renders; elsewhere a click opens the popover -->
{#if deviceStore.isMobile}
	{#if corner}
		<!-- a phone's corner key, the same glass key as the menu key across from it -->
		<GlassKey
			aria-expanded={gaugePopup.open}
			aria-haspopup="dialog"
			class={className}
			label="Context usage"
			onclick={gaugePopupToggle}
		>
			{@render dial('key')}
		</GlassKey>
	{:else}
		<button
			aria-expanded={gaugePopup.open}
			aria-haspopup="dialog"
			aria-label="Context usage"
			class={['flex size-6 items-center justify-center rounded-full', className]}
			onclick={gaugePopupToggle}
			type="button"
		>
			<!-- a phone gets the larger dial: the trigger is a touch target there -->
			{@render dial('md')}
		</button>
	{/if}
{:else}
	<Popover.Root bind:open={gaugePopup.open}>
		<Popover.Trigger
			bind:ref={triggerRef}
			aria-label="Context usage"
			class={cn(
				buttonVariants({ variant: 'ghost' }),
				'size-7 cursor-pointer rounded-full p-0',
				className
			)}
			onclick={() => isDocked && chatSidePanelStore.flash(ChatSidePanel.CONTEXT)}
		>
			{@render dial('sm')}
		</Popover.Trigger>

		<!-- under the dial, and above it where the form sits at the screen's bottom, as the model and
		     permission menus do; the dial ends the chip row, so the panel hangs from its right edge -->
		<!-- bits-ui sets aria-haspopup="dialog" on the trigger but gives the content no role -->
		<!-- the grip carries the panel off by its own translate, apart from the transform that places
		     and animates the popover; let go short of the side, it glides back under the dial -->
		<Popover.Content
			align="end"
			aria-label="Context"
			class={[
				'w-80 rounded-xl p-3 text-body-sm',
				!isCarried && 'transition-[translate] duration-200'
			]}
			customAnchor={cardAnchor}
			role="dialog"
			side="bottom"
			sideOffset={cardAnchor ? CHAT_FORM_PANEL_GAP_PX : DIAL_SIDE_OFFSET}
			style="translate: {carried.x}px {carried.y}px"
		>
			<!-- with the Context card beside the chat, the popover keeps to the basics: the card has the rest -->
			<ContextGaugePanel basic={isDocked} showAutoCompact>
				{#snippet action()}
					{#if chatSidePanelStore.canDock && !isDocked}
						<ChatScreenSidePanelGrip
							bind:offset={carried}
							class="-my-1 -mr-1"
							onDock={() => (gaugePopup.open = false)}
							panel={ChatSidePanel.CONTEXT}
						/>
					{/if}
				{/snippet}
			</ContextGaugePanel>
		</Popover.Content>
	</Popover.Root>
{/if}
