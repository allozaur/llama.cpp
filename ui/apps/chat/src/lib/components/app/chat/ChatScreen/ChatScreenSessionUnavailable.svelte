<!--
	Above the chat form of an agent session llama-server cannot run now (it was restarted without
	`--agent`): the session stays readable, and this says why it cannot go on.
-->
<script lang="ts">
	import * as Alert from '@ggml-org/llama-ui/ui/alert';
	import { Lock } from '@lucide/svelte';
	import { ICON_CLASS_DEFAULT, SESSION_UNAVAILABLE_TEXT } from '#lib/constants/index.ts';
</script>

<div class="pointer-events-auto mx-auto mb-4 w-full max-w-3xl px-1">
	<Alert.Root variant="warning">
		<Lock class={ICON_CLASS_DEFAULT} />

		<Alert.Title>{SESSION_UNAVAILABLE_TEXT.TITLE}</Alert.Title>

		<Alert.Description>{SESSION_UNAVAILABLE_TEXT.DESCRIPTION}</Alert.Description>
	</Alert.Root>
</div>
