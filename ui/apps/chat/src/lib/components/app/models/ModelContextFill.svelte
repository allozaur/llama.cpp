<script lang="ts">
	import {
		colorLevelFromPercent,
		colorLevelTextClass
	} from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/context-gauge.ts';
	import { contextStatsStore } from '#lib/stores/index.ts';

	const percent = $derived(contextStatsStore.contextPercent ?? 0);
	const levelClass = $derived(colorLevelTextClass(colorLevelFromPercent(percent)));
</script>

<!-- how full the context is, as a faint fill behind the trigger's text: a phone's gauge -->
<div
	aria-hidden="true"
	class="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] {levelClass}"
>
	<div
		style:width="{percent}%"
		class="h-full bg-current opacity-15 transition-[width] duration-300 ease-out motion-reduce:transition-none"
	></div>
</div>
