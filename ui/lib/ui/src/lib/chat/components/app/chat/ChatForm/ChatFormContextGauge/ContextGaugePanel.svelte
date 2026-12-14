<script lang="ts">
	import ContextGaugeBreakdown from './ContextGaugeBreakdown.svelte';
	import ContextGaugeDetails from './ContextGaugeDetails.svelte';
	import ContextGaugeLoadModel from './ContextGaugeLoadModel.svelte';
	import { gaugePopupClose } from './gauge-popup.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { FoldVertical, Loader2 } from '@lucide/svelte';
	import {
		colorLevelBgClass,
		colorLevelValueTextClass
	} from '#lib/chat/components/app/chat/ChatForm/ChatFormContextGauge/context-gauge.ts';
	import {
		AUTO_COMPACT_HINT,
		AUTO_COMPACT_LABEL,
		COMPACT_ACTION_LABEL,
		COMPACTION,
		compactionSubject,
		CONTEXT_PANEL_TITLE,
		SETTINGS_KEYS,
		SWITCH_SIZE
	} from '#lib/chat/constants/index.ts';
	import { useContextBreakdown } from '#lib/chat/hooks/use-context-breakdown.svelte.ts';
	import { useContextGauge } from '#lib/chat/hooks/use-context-gauge.svelte.ts';
	import { agentMode } from '#lib/chat/stores/agent-mode.svelte.ts';
	import {
		agenticStore,
		chatStore,
		conversationsStore,
		deviceStore,
		settingsStore
	} from '#lib/chat/stores/index.ts';
	import { formatParameters } from '#lib/chat/utils/formatters.ts';
	import { isAgentSession } from '#lib/chat/utils/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		/** What the title row ends with: the grip that carries the panel off, or its way back. */
		action?: Snippet;
		/** The drawer brings its own title, so the panel drops the inline one there. */
		inDrawer?: boolean;
		/** The side panel's card draws the title and the usage in its own header. */
		headless?: boolean;
		/**
		 * The basics alone, while the Context card shows the rest beside the chat: how much is used of
		 * how much, its bar, and the average speeds.
		 */
		basic?: boolean;
		/** Also holds the switch for compacting on its own: the card beside the chat, and the popover. */
		showAutoCompact?: boolean;
	}

	let {
		action,
		basic = false,
		headless = false,
		inDrawer = false,
		showAutoCompact = false
	}: Props = $props();

	const gauge = useContextGauge();
	const breakdown = useContextBreakdown();

	// The gauge hook wraps a processing state instance that only follows the
	// live stream while its own monitoring flag is set, so the panel instance
	// starts monitoring like the dial does.
	$effect(() => {
		gauge.startMonitoring();
	});

	const showProgressBar = $derived(
		gauge.contextTotal !== null &&
			gauge.contextTotal > 0 &&
			(gauge.activeModelId !== null || gauge.isActiveModelLoaded)
	);

	// a phone's drawer, the context one or the session's: a button a thumb finds, clear of the
	// switch above it
	const isTouchSized = $derived(inDrawer || deviceStore.isMobile);
	const showCompactButton = $derived(chatStore.canCompact(conversationsStore.activeMessages));

	const compactLabel = $derived(
		COMPACT_ACTION_LABEL(compactionSubject(isAgentSession(conversationsStore.activeConversation)))
	);

	const activeConvId = $derived(conversationsStore.activeConversation?.id ?? null);

	// A summary in flight keeps the panel open for the numbers, so the action
	// reports the run instead of inviting a second one.
	const isCompacting = $derived(activeConvId !== null && chatStore.isCompacting(activeConvId));

	const isCompactDisabled = $derived.by(() => {
		if (!activeConvId) return true;

		return chatStore.isChatLoading(activeConvId) || agenticStore.isRunning(activeConvId);
	});

	// compacting on its own follows an agentic run, so the switch is the agent's
	const hasAutoCompact = $derived(showAutoCompact && agentMode.fromServer);
	const isAutoCompactOn = $derived(
		settingsStore.config[SETTINGS_KEYS.AGENTIC_AUTO_COMPACT] === true
	);
	const autoCompactBudget = $derived(
		Number(settingsStore.config[SETTINGS_KEYS.AGENTIC_AUTO_COMPACT_BUDGET_PERCENT]) ||
			COMPACTION.DEFAULT_BUDGET_PERCENT
	);

	function handleCompact() {
		gaugePopupClose();
		chatStore.compactConversation();
	}
</script>

{#snippet usage()}
	<span class="font-mono text-muted-foreground">
		{formatParameters(gauge.contextUsed)}
		/ {gauge.contextTotal !== null ? formatParameters(gauge.contextTotal) : '-'}
	</span>
{/snippet}

{#snippet compactAction()}
	{#if showCompactButton}
		<Button
			class="w-full gap-1.5"
			disabled={isCompactDisabled}
			onclick={handleCompact}
			size={isTouchSized ? 'lg' : 'sm'}
			variant="secondary"
		>
			{#if isCompacting}
				<Loader2 class="size-icon-md animate-spin" />
				Compacting...
			{:else}
				<FoldVertical class="size-icon-md" />
				{compactLabel}
			{/if}
		</Button>
	{/if}
{/snippet}

{#snippet body()}
	{#if gauge.activeModelId !== null && !gauge.isActiveModelLoaded}
		<!-- what takes room shows with or without the model: its parts are counted roughly until it
		     is loaded, as asking the tokenizer of an unloaded model would load it -->
		{#if !basic && breakdown.used.some((part) => part.tokens > 0)}
			<!-- without the context's size there is nothing to cut a bar from: the rows alone -->
			<ContextGaugeBreakdown
				parts={breakdown.parts}
				rowsOnly={!gauge.contextTotal}
				used={breakdown.used}
			/>
		{/if}

		<ContextGaugeLoadModel
			isLoading={gauge.isActiveModelLoading}
			modelId={gauge.activeModelId}
			onLoad={gauge.loadModel}
		/>
	{:else if showProgressBar}
		<div class="flex justify-between text-caption text-muted-foreground max-md:text-body-sm">
			<span>
				<span class={colorLevelValueTextClass(gauge.colorLevel)}>{gauge.contextPercent}%</span>
				used
			</span>

			<span>
				<span class={colorLevelValueTextClass(gauge.colorLevel)}>
					{formatParameters(gauge.contextAvailable ?? 0)}
				</span>
				remaining
			</span>
		</div>

		<!-- what the context is made of, once something is in it: an empty one has nothing to break down -->
		{#if headless}
			<!-- the card: the bar cut into what fills the context, each part in its colour -->
			{#if gauge.contextUsed > 0}
				<ContextGaugeBreakdown parts={breakdown.parts} used={breakdown.used} />
			{/if}
		{:else}
			<!-- the popover's bar is the gauge's own meter: blue while the context is simply being
			     used, the warning's and then the danger's colour as it runs short -->
			<div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
				<div
					style:width="{gauge.contextPercent}%"
					class={[
						'h-full rounded-full transition-[width] duration-300',
						colorLevelBgClass(gauge.colorLevel)
					]}
				></div>
			</div>

			<!-- the rows too, where no card shows them beside the chat -->
			{#if !basic && gauge.contextUsed > 0}
				<ContextGaugeBreakdown parts={breakdown.parts} rowsOnly used={breakdown.used} />
			{/if}
		{/if}
	{:else}
		<div class="text-caption text-muted-foreground max-md:text-body-sm">
			No context info available
		</div>
	{/if}

	{#if gauge.hasAnyUsage}
		<ContextGaugeDetails
			averageDecodeSpeed={gauge.averageTokensPerSecond}
			averagePrefillSpeed={gauge.averagePrefillTokensPerSecond}
			cumulativeCacheTotal={gauge.cumulativeCacheTotal}
			cumulativeOutput={gauge.cumulativeOutput}
			cumulativeRead={gauge.cumulativeRead}
			currentCache={gauge.currentCache}
			currentFresh={gauge.currentFresh}
			currentOutput={gauge.currentOutput}
			currentRead={gauge.currentRead}
			kvTotal={gauge.kvTotal}
			speedsOnly={basic}
			transientDetails={gauge.transientDetails}
		/>
	{/if}
{/snippet}

<!-- the shell's padding is the panel's only margin, as in the form's other panels, rather than the
     two stacking; a drawer brings its own frame and so asks the panel for a wider one -->
<div class={['flex flex-col gap-3', inDrawer && 'px-4 pb-4 max-md:gap-4']}>
	{#if headless}
		<!-- the header beside it says it all -->
	{:else if inDrawer}
		{@render usage()}
	{:else}
		<div class="flex items-center gap-2">
			<span class="font-medium">{CONTEXT_PANEL_TITLE}</span>

			<span class="text-muted-foreground">·</span>

			{@render usage()}

			{#if action}
				<span class="ml-auto flex shrink-0">{@render action()}</span>
			{/if}
		</div>
	{/if}

	{@render body()}

	{#if hasAutoCompact || showCompactButton}
		<!-- one group, apart from the numbers above: the switch says when it compacts by itself, the
		     button does it now -->
		<div class={['mt-2 flex flex-col', isTouchSized ? 'gap-5' : 'gap-3.5']}>
			{#if hasAutoCompact}
				<!-- the whole row is the switch's label, so a click anywhere on it flips the switch -->
				<label class="flex cursor-pointer items-center gap-2">
					<!-- one line of text: the smaller hint sits on the label's baseline, a plain space apart -->
					<span class="min-w-0 truncate">
						{AUTO_COMPACT_LABEL}
						<span class="text-caption text-muted-foreground">
							{AUTO_COMPACT_HINT(autoCompactBudget)}
						</span>
					</span>

					<Switch
						checked={isAutoCompactOn}
						class="ml-auto"
						onCheckedChange={(checked) =>
							settingsStore.updateConfig(SETTINGS_KEYS.AGENTIC_AUTO_COMPACT, checked)}
						size={isTouchSized ? SWITCH_SIZE.TOUCH : SWITCH_SIZE.DENSE}
					/>
				</label>
			{/if}

			{@render compactAction()}
		</div>
	{/if}
</div>
