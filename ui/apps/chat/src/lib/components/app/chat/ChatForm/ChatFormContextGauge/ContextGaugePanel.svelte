<script lang="ts">
	import { colorLevelValueTextClass } from './context-gauge';
	import ContextGaugeBreakdown from './ContextGaugeBreakdown.svelte';
	import ContextGaugeDetails from './ContextGaugeDetails.svelte';
	import ContextGaugeLoadModel from './ContextGaugeLoadModel.svelte';
	import { gaugePopupClose } from './gauge-popup.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { FoldVertical, Loader2 } from '@lucide/svelte';
	import {
		AUTO_COMPACT_HINT,
		AUTO_COMPACT_LABEL,
		CHAT_SIDE_PANEL_ROW_ACTION_CLASS,
		CHAT_SIDE_PANEL_ROW_CLASS,
		CHAT_SIDE_PANEL_ROWS_CLASS,
		CHAT_SIDE_PANEL_ROWS_END_ATTRIBUTE,
		COMPACTION,
		CONTEXT_PANEL_TITLE,
		SETTINGS_KEYS,
		SWITCH_SIZE
	} from '#lib/constants/index.ts';
	import { useContextBreakdown } from '#lib/hooks/use-context-breakdown.svelte.ts';
	import { useContextGauge } from '#lib/hooks/use-context-gauge.svelte.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import {
		agenticStore,
		chatStore,
		conversationsStore,
		deviceStore,
		settingsStore
	} from '#lib/stores/index.ts';
	import { formatParameters } from '#lib/utils/formatters.ts';

	interface Props {
		/** The side panel card shows the title and usage in its own header. */
		headless?: boolean;
		/** The drawer brings its own title, so the panel drops the inline one there. */
		inDrawer?: boolean;
		/** The basics alone: how much is used of how much, its bar, and the average speeds. */
		basic?: boolean;
	}

	// a row is taller than its text: the negative margin keeps the text in place; none at the bottom, where the card clips
	const CARD_ROWS_CLASS = [CHAT_SIDE_PANEL_ROWS_CLASS, '-mt-1.5'];

	let { basic = false, headless = false, inDrawer = false }: Props = $props();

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

	// a phone's drawer: a button a thumb finds, clear of the switch above it
	const isTouchSized = $derived(inDrawer || deviceStore.isMobile);
	const showCompactButton = $derived(chatStore.canCompact(conversationsStore.activeMessages));

	// compacting on its own follows an agentic run, so the switch is the agent's
	const activeConvId = $derived(conversationsStore.activeConversation?.id ?? null);
	const hasAutoCompact = $derived(activeConvId && (agentMode.enabled || agentMode.server));
	const autoCompactBudget = $derived(
		Number(settingsStore.config[SETTINGS_KEYS.AGENTIC_AUTO_COMPACT_BUDGET_PERCENT]) ||
			COMPACTION.DEFAULT_BUDGET_PERCENT
	);

	// A summary in flight keeps the panel open for the numbers, so the action
	// reports the run instead of inviting a second one.
	const isCompacting = $derived(activeConvId !== null && chatStore.isCompacting(activeConvId));

	const isCompactDisabled = $derived.by(() => {
		if (!activeConvId) return true;

		return chatStore.isChatLoading(activeConvId) || agenticStore.isRunning(activeConvId);
	});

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
				Compact conversation
			{/if}
		</Button>
	{/if}
{/snippet}

{#snippet body()}
	{#if gauge.activeModelId !== null && !gauge.isActiveModelLoaded}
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

		<!-- in the card, an empty context has nothing to break down -->
		{#if !headless || gauge.contextUsed > 0}
			<ContextGaugeBreakdown parts={breakdown.parts} used={breakdown.used} />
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
		<!-- the card header shows the title and usage -->
	{:else if inDrawer}
		{@render usage()}
	{:else}
		<div class="flex items-center gap-2">
			<span class="font-medium">{CONTEXT_PANEL_TITLE}</span>

			<span class="text-muted-foreground">·</span>

			{@render usage()}
		</div>
	{/if}

	{@render body()}

	{#if hasAutoCompact || showCompactButton}
		<!-- apart from the numbers above: the switch says when it compacts by itself, the button does it now -->
		<div class={['mt-2 flex flex-col', isTouchSized ? 'gap-5' : 'gap-3.5']}>
			{#if hasAutoCompact}
				<!-- the whole row is the switch's label, so a click anywhere on it flips the switch -->
				<div
					class={headless ? CARD_ROWS_CLASS : 'contents'}
					{...{
						[CHAT_SIDE_PANEL_ROWS_END_ATTRIBUTE]: headless && !showCompactButton ? '' : undefined
					}}
				>
					<label
						class={headless
							? [CHAT_SIDE_PANEL_ROW_CLASS, CHAT_SIDE_PANEL_ROW_ACTION_CLASS]
							: 'flex cursor-pointer items-center gap-2'}
					>
						<!-- the hint sits on the label's baseline, one space apart -->
						<span class="min-w-0 truncate">
							{AUTO_COMPACT_LABEL}

							<span class="text-caption text-muted-foreground">
								{AUTO_COMPACT_HINT(autoCompactBudget)}
							</span>
						</span>

						<Switch
							checked={chatStore.autoCompactEnabled}
							class="ml-auto"
							onCheckedChange={(checked) => void conversationsStore.setAutoCompact(checked)}
							size={isTouchSized ? SWITCH_SIZE.TOUCH : SWITCH_SIZE.DENSE}
						/>
					</label>
				</div>
			{/if}

			{@render compactAction()}
		</div>
	{/if}
</div>
