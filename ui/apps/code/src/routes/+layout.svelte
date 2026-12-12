<script lang="ts">
	import '../app.css';
	import { AppShell } from '@ggml-org/llama-ui/chat/components/app/index.ts';

	let { children } = $props();
</script>

<AppShell>
	{@render children?.()}
</AppShell>
