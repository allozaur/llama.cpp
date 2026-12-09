<script lang="ts">
	import logo from '@ggml-org/llama-mcp/logo.svg?raw';
	import SvgLogo from '#lib/components/app/misc/SvgLogo.svelte';

	interface Props {
		class?: string;
	}

	let { class: className = '' }: Props = $props();
</script>

<SvgLogo class={className} svg={logo} />
