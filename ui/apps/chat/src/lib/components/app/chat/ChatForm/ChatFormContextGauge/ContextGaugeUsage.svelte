<script lang="ts">
	import { useContextGauge } from '#lib/hooks/use-context-gauge.svelte.ts';
	import { formatParameters } from '#lib/utils/index.ts';

	const gauge = useContextGauge();

	$effect(() => {
		gauge.startMonitoring();
	});
</script>

<span class="font-mono text-muted-foreground">
	{formatParameters(gauge.contextUsed)}
	/ {gauge.contextTotal !== null ? formatParameters(gauge.contextTotal) : '-'}
</span>
