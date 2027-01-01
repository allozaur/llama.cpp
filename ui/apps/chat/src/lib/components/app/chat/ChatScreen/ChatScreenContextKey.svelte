<script lang="ts">
	import { InsetList, SheetHeader } from '@ggml-org/llama-ui/app/sheets';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import GlassKey from '#lib/components/app/actions/GlassKey.svelte';
	import { colorLevelFromPercent } from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/context-gauge.ts';
	import ContextGaugeDial from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/ContextGaugeDial.svelte';
	import ContextGaugePanel from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/ContextGaugePanel.svelte';
	import { gaugePopup } from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/gauge-popup.svelte.ts';
	import { SHEET_SHORT_HEIGHT_CLASS } from '#lib/constants/index.ts';
	import { contextStatsStore } from '#lib/stores/index.ts';

	let { belowEnvironment }: { belowEnvironment: boolean } = $props();

	const percent = $derived(
		contextStatsStore.isActiveModelLoaded ? contextStatsStore.contextPercent : null
	);
</script>

<GlassKey
	aria-expanded={gaugePopup.open}
	aria-haspopup="dialog"
	class={`sidebar-reveal-pin-top fixed top-(--corner-control-top) right-4 z-20 ${belowEnvironment ? 'mt-13' : ''}`}
	label={percent === null ? 'Context usage' : `Context usage, ${percent}% used`}
	onclick={() => (gaugePopup.open = true)}
>
	<ContextGaugeDial
		level={colorLevelFromPercent(percent)}
		loading={contextStatsStore.isActiveModelLoading}
		percent={percent === null ? null : Math.min(percent, 100)}
		size="key"
	/>
</GlassKey>

<Drawer.Root bind:open={gaugePopup.open} shouldScaleBackground={false}>
	<Drawer.Content
		class="gap-0 overflow-hidden {SHEET_SHORT_HEIGHT_CLASS} {SHEET_CONTENT_CLASS}"
		onOpenAutoFocus={(event) => event.preventDefault()}
	>
		<SheetHeader title="Context" />

		<Drawer.Description class="sr-only"
			>Context window usage for this conversation</Drawer.Description
		>

		<div
			class="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,var(--safe-area-bottom))]"
		>
			<InsetList class="p-4"><ContextGaugePanel inDrawer /></InsetList>
		</div>
	</Drawer.Content>
</Drawer.Root>
