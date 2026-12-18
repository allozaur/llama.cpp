<script lang="ts" module>
	import { VoiceBeam } from '@ggml-org/llama-ui/voice';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	// a light that runs around the edge of a card that listens, e.g. the chat form in voice mode
	const { Story } = defineMeta({
		component: VoiceBeam,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama UI/Voice/VoiceBeam'
	});
</script>

<Story name="Around a card" asChild>
	<div class="relative isolate h-28 w-[28rem] max-w-full rounded-3xl border border-border bg-muted p-4">
		<div class="absolute inset-0 -z-10 rounded-[inherit]">
			<VoiceBeam class="size-full" />
		</div>

		<p class="text-body-sm text-muted-foreground">Listening...</p>
	</div>
</Story>
