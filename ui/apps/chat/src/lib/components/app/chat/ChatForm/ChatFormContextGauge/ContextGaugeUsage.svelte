<!-- The context's reading in one line, used and total, beside a title: the popover's and the side
     panel card's. -->
<script lang="ts">
	import { useContextGauge } from '#lib/hooks/use-context-gauge.svelte.ts';
	import { formatParameters } from '#lib/utils/formatters.ts';

	const gauge = useContextGauge();

	$effect(() => {
		gauge.startMonitoring();
	});
</script>

<span class="font-mono text-muted-foreground">
	{formatParameters(gauge.contextUsed)}
	/ {gauge.contextTotal !== null ? formatParameters(gauge.contextTotal) : '-'}
</span>
