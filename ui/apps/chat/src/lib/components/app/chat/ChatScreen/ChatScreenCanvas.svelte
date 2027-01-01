<script lang="ts">
	import ChatScreenCanvasPicker from './ChatScreenCanvasPicker.svelte';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import * as Popover from '@ggml-org/llama-ui/ui/popover';
	import { ChevronDown, FileCode2, PanelRight, Plus, SquareTerminal } from '@lucide/svelte';
	import ChatFormBackgroundTaskRow from '#lib/components/app/chat/ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTaskRow.svelte';
	import ChatMessageVisual from '#lib/components/app/chat/ChatMessages/ChatMessage/ChatMessageToolCall/ChatMessageVisual.svelte';
	import ChatMessageVisualFullscreen from '#lib/components/app/chat/ChatMessages/ChatMessage/ChatMessageToolCall/ChatMessageVisualFullscreen.svelte';
	import ChatTabsItem from '#lib/components/app/chat/ChatTabs/ChatTabsItem.svelte';
	import { ScrollCarousel } from '#lib/components/app/index.ts';
	import {
		CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY,
		CHAT_SIDE_PANEL_TEXT,
		SHEET_FULL_HEIGHT_CLASS,
		UI_DATA_ATTRS
	} from '#lib/constants/index.ts';
	import { MouseButton } from '#lib/enums/index.ts';
	import { useScrollCarousel } from '#lib/hooks/use-scroll-carousel.svelte.ts';
	import { chatCanvasStore as canvas, deviceStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { browser } from '$app/env';
	import { page } from '$app/state';
	import { Tabs } from 'bits-ui';
	import { tick } from 'svelte';

	let { chatWidth = 0 }: { chatWidth?: number } = $props();

	const savedSplit = browser ? Number(localStorage.getItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY)) : 0;
	let split = $state(savedSplit > 0 && savedSplit < 1 ? savedSplit : 0.5);
	let drag = $state<{ pointerId: number; x: number; width: number } | null>(null);
	let width = $state(0);
	let picking = $state(false);

	// Only chat and canvas share the space left by the two sidebars.
	const available = $derived(chatWidth + width);
	const minSplit = $derived(Math.min(0.4, 320 / available));
	const clampSplit = (value: number) => Math.min(1 - minSplit, Math.max(minSplit, value));
	const share = $derived(clampSplit(split));

	function saveSplit() {
		if (split === 0.5) localStorage.removeItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY);
		else localStorage.setItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY, String(split));
	}

	function startResize(event: PointerEvent) {
		if (event.button !== MouseButton.PRIMARY || drag) return;

		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = { pointerId: event.pointerId, width, x: event.clientX };
	}

	function resize(event: PointerEvent) {
		if (drag?.pointerId !== event.pointerId || !available) return;

		split = clampSplit((drag.width + drag.x - event.clientX) / available);
	}

	function finishResize(event: PointerEvent) {
		if (drag?.pointerId !== event.pointerId) return;

		drag = null;
		saveSplit();
	}

	function resizeByKey(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

		event.preventDefault();
		split = clampSplit(share + (event.key === 'ArrowLeft' ? 0.025 : -0.025));
		saveSplit();
	}

	$effect(() => {
		canvas.width = canvas.open && !deviceStore.isMobile ? width : 0;

		if (!canvas.open || deviceStore.isMobile) drag = null;
	});

	const carousel = useScrollCarousel();
	const activeTab = $derived(canvas.tabs.find((tab) => tab.id === canvas.activeId));

	$effect(() => {
		void page.params.id;
		void serverSessions.environment;

		return () => canvas.reset();
	});

	$effect(() => {
		const strip = carousel.scrollContainer;

		if (!strip || !canvas.open) return;

		void canvas.activeId;
		void tick().then(() => {
			const tab = strip.querySelector<HTMLElement>(`[${UI_DATA_ATTRS.ACTIVE_TAB}]`);

			if (tab) carousel.scrollToCenter(tab);
		});
	});
</script>

{#snippet content()}
	<Tabs.Root bind:value={canvas.activeId} class="flex min-h-0 flex-1 flex-col">
		<div
			class="flex shrink-0 items-center gap-1 border-b border-divider pt-2 pr-(--sidebar-inset) pb-1 pl-1 md:pt-[var(--chat-toolbar-top,var(--chat-tabs-padding-top))] md:pr-[calc(var(--sidebar-inset)+var(--titlebar-area-end-inset))] md:[&_button]:titlebar-no-drag"
			data-vaul-no-drag
		>
			{#if canvas.tabs.length}
				<ScrollCarousel
					{carousel}
					class="h-(--chat-tabs-bar-height) min-w-0 flex-1"
					containerClass="flex h-(--chat-tabs-bar-height) min-w-0 items-center"
					innerClass="items-center gap-1"
				>
					<Tabs.List aria-label="Canvas tabs" class="flex items-center gap-1.25 pr-2">
						{#each canvas.tabs as tab (tab.id)}
							<ChatTabsItem
								isActive={canvas.activeId === tab.id}
								onAuxClick={(id, event) => {
									if (event.button !== 1) return;

									event.preventDefault();
									canvas.close(id);
								}}
								onClose={(id) => canvas.close(id)}
								tab={{
									icon: 'html' in tab ? FileCode2 : SquareTerminal,
									id: tab.id,
									name: tab.title
								}}
							/>
						{/each}
					</Tabs.List>

					<Popover.Root bind:open={picking}>
						<Popover.Trigger
							aria-label="Open canvas tab"
							class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
							title="Open canvas tab"
						>
							<Plus class="size-icon-md" />
						</Popover.Trigger>

						<Popover.Content
							align="start"
							aria-label="Open canvas tab"
							class="max-h-[50dvh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto p-1"
							role="dialog"
						>
							<ChatScreenCanvasPicker onSelect={() => (picking = false)} />
						</Popover.Content>
					</Popover.Root>
				</ScrollCarousel>
			{:else}
				<span
					class="flex h-(--chat-tabs-bar-height) min-w-0 flex-1 items-center px-3 text-label font-medium"
					>Canvas</span
				>
			{/if}

			{#if activeTab && 'html' in activeTab}
				<ChatMessageVisualFullscreen compact html={activeTab.html} title={activeTab.title} />
			{/if}

			<Button
				aria-expanded={true}
				aria-label="Hide canvas"
				class="size-8 shrink-0 rounded-full md:bg-foreground/10"
				onclick={() => (canvas.open = false)}
				size="icon-sm"
				title="Hide canvas"
				variant="ghost"
			>
				{#if deviceStore.isMobile}
					<ChevronDown class="size-icon-md" />
				{:else}
					<PanelRight class="size-icon-md" />
				{/if}
			</Button>
		</div>

		{#if !canvas.tabs.length}
			<div class="min-h-0 flex-1 overflow-y-auto p-2">
				<ChatScreenCanvasPicker />
			</div>
		{/if}

		{#each canvas.tabs as tab (tab.id)}
			<Tabs.Content
				class="min-h-0 flex-1 overflow-auto overscroll-contain p-4 text-body-sm"
				value={tab.id}
			>
				{#if 'html' in tab}
					<ChatMessageVisual html={tab.html} title={tab.title} />
				{:else if canvas.activeId === tab.id && canvas.open}
					<ChatFormBackgroundTaskRow canvas task={tab.task} />
				{/if}
			</Tabs.Content>
		{/each}
	</Tabs.Root>
{/snippet}

{#if deviceStore.isMobile}
	<Drawer.Root bind:open={canvas.open} shouldScaleBackground={false}>
		<Drawer.Content
			class="gap-0 overflow-hidden pb-safe {SHEET_FULL_HEIGHT_CLASS} {SHEET_CONTENT_CLASS}"
		>
			<Drawer.Title class="sr-only">Canvas</Drawer.Title>

			<Drawer.Description class="sr-only"
				>HTML visuals and background task output</Drawer.Description
			>

			{@render content()}
		</Drawer.Content>
	</Drawer.Root>
{:else if canvas.open}
	<aside
		bind:offsetWidth={width}
		style:flex-grow={share / (1 - share)}
		aria-label="Canvas"
		class="sticky top-0 z-25 -mt-(--titlebar-area-height) flex h-dvh min-w-0 flex-1 flex-col self-start bg-background"
	>
		<!-- A focusable separator is an adjustable splitter. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			aria-label="Resize canvas"
			aria-orientation="vertical"
			aria-valuemax={Math.round(100 * (1 - minSplit))}
			aria-valuemin={Math.round(100 * minSplit)}
			aria-valuenow={Math.round(100 * share)}
			class={[
				'titlebar-no-drag absolute inset-y-0 -left-1 z-20 w-2 cursor-ew-resize touch-none select-none focus-visible:bg-foreground/15',
				drag ? 'bg-foreground/15' : 'hover:bg-foreground/6'
			]}
			ondblclick={() => {
				split = 0.5;
				saveSplit();
			}}
			onkeydown={resizeByKey}
			onlostpointercapture={finishResize}
			onpointercancel={finishResize}
			onpointerdown={startResize}
			onpointermove={resize}
			onpointerup={finishResize}
			role="separator"
			tabindex="0"
			title={CHAT_SIDE_PANEL_TEXT.RESIZE_HINT}
		></div>

		<div class="flex min-h-0 flex-1 flex-col overflow-hidden border-l border-divider">
			{@render content()}
		</div>
	</aside>
{/if}
