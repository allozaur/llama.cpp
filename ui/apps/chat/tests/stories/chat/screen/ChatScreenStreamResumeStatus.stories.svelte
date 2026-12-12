<script lang="ts" module>
	import ChatScreenStreamResumeStatus from '@ggml-org/llama-ui/chat/components/app/chat/ChatScreen/ChatScreenStreamResumeStatus.svelte';
	import { StreamConnectionState } from '@ggml-org/llama-ui/chat/enums/index.ts';
	import { chatStore } from '@ggml-org/llama-ui/chat/stores/index.ts';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	const { Story } = defineMeta({
		component: ChatScreenStreamResumeStatus,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/Chat/ChatScreen/ChatScreenStreamResumeStatus'
	});
</script>

<!-- only RESUMING renders; STREAMING and LOST render nothing -->
<Story
	asChild
	beforeEach={() => {
		chatStore.streamConnectionState = StreamConnectionState.RESUMING;
	}}
	name="Default"
>
	<div class="w-[48rem]">
		<ChatScreenStreamResumeStatus />
	</div>
</Story>
