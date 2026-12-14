<!--
	Above the chat form of an agent session llama-server cannot run now (it was restarted without
	`--agent`): the session stays readable, and this says why it cannot go on.
-->
<script lang="ts">
	import * as Alert from '@ggml-org/llama-ui/ui/alert';
	import { Lock } from '@lucide/svelte';
	import {
		CHAT_FORM_PANEL_GAP_PX,
		ICON_CLASS_DEFAULT,
		SESSION_UNAVAILABLE_TEXT
	} from '#lib/chat/constants/index.ts';
</script>

<div
	style:margin-bottom="{CHAT_FORM_PANEL_GAP_PX}px"
	class="pointer-events-auto mx-auto w-full max-w-(--chat-column-width) px-1"
>
	<Alert.Root variant="warning">
		<Lock class={ICON_CLASS_DEFAULT} />

		<Alert.Title>{SESSION_UNAVAILABLE_TEXT.TITLE}</Alert.Title>

		<Alert.Description>{SESSION_UNAVAILABLE_TEXT.DESCRIPTION}</Alert.Description>
	</Alert.Root>
</div>
