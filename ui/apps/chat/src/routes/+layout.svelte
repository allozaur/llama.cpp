<script lang="ts">
	import '../app.css';
	import { AppShell } from '@ggml-org/llama-ui/chat/components/app/index.ts';
	import { PwaMetaTags, PwaRefreshAlert } from '@ggml-org/llama-ui/chat/components/pwa/index.ts';
	import { usePwa } from '@ggml-org/llama-ui/chat/hooks/use-pwa.svelte.ts';

	let { children } = $props();

	// Keep the hook object intact: destructuring would read its getters once and freeze them
	const pwa = usePwa();
</script>

<svelte:head>
	<PwaMetaTags />
</svelte:head>

<AppShell>
	{@render children?.()}

	{#snippet corner()}
		<PwaRefreshAlert needRefresh={pwa.needRefresh} updateServiceWorker={pwa.updateServiceWorker} />
	{/snippet}
</AppShell>

<!-- a debug tool, kept with the tests and loaded on demand, so it stays out of the production bundle -->
{#if import.meta.env.DEV && import.meta.env.VITE_DEBUG}
	{#await import('../../tests/debug/ViewportProbe.svelte') then { default: ViewportProbe }}
		<ViewportProbe />
	{/await}
{/if}
