<script lang="ts">
	import ContextGaugeDial from './ContextGaugeDial.svelte';
	import ContextGaugePanel from './ContextGaugePanel.svelte';
	import { gaugePopup } from './gauge-popup.svelte';
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as Popover from '@ggml-org/llama-ui/ui/popover';
	import { cn } from '@ggml-org/llama-ui/utils';
	import { CHAT_FORM_PANEL_GAP_PX } from '#lib/constants/index.ts';
	import { useContextGauge } from '#lib/hooks/use-context-gauge.svelte.ts';
	import { chatStore, conversationsStore, deviceStore } from '#lib/stores/index.ts';
	import { chatFormCardAnchor } from '#lib/utils/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		/** Sizes and places the trigger. */
		class?: string;
	}

	let { class: className = '' }: Props = $props();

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
</script>

<!-- a phone shows the context in the model sheet; the effects above still keep it current -->
{#if !deviceStore.isMobile}
	<Popover.Root bind:open={gaugePopup.open}>
		<Popover.Trigger
			bind:ref={triggerRef}
			aria-label="Context usage"
			class={cn(
				buttonVariants({ variant: 'ghost' }),
				'size-7 cursor-pointer rounded-full p-0',
				className
			)}
		>
			<!-- the dial spins its own arc while the model loads: the popover shows its progress -->
			<ContextGaugeDial
				level={gauge.colorLevel}
				loading={gauge.isActiveModelLoading}
				percent={gauge.contextPercent}
			/>
		</Popover.Trigger>

		<!-- under the dial, and above it where the form sits at the screen's bottom, as the model and
		     permission menus do; the dial ends the chip row, so the panel hangs from its right edge -->
		<!-- bits-ui sets aria-haspopup="dialog" on the trigger but gives the content no role -->
		<Popover.Content
			align="end"
			aria-label="Context"
			class="w-80 rounded-xl p-3 text-body-sm"
			customAnchor={cardAnchor}
			role="dialog"
			side="bottom"
			sideOffset={cardAnchor ? CHAT_FORM_PANEL_GAP_PX : DIAL_SIDE_OFFSET}
		>
			<!-- the popover keeps to the basics -->
			<ContextGaugePanel basic />
		</Popover.Content>
	</Popover.Root>
{/if}
