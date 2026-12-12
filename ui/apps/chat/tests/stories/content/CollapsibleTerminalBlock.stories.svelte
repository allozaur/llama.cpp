<script lang="ts" module>
	import CollapsibleTerminalBlock from '@ggml-org/llama-ui/chat/components/app/content/CollapsibleTerminalBlock.svelte';
	import { SquareTerminal } from '@lucide/svelte';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	const { Story } = defineMeta({
		component: CollapsibleTerminalBlock,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/Content/CollapsibleTerminalBlock'
	});
</script>

<Story asChild name="Default">
	<div class="w-[36rem]">
		<CollapsibleTerminalBlock icon={SquareTerminal} open subtitle="exit 0" title="cargo test">
			<pre class="p-3 font-mono text-caption">running 3 tests
test borrow::longest ... ok
test borrow::shorter ... ok
test borrow::equal ... ok

test result: ok. 3 passed; 0 failed</pre>
		</CollapsibleTerminalBlock>
	</div>
</Story>
