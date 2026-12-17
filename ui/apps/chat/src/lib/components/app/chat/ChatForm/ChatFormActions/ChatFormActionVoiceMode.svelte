<!--
	Voice mode's button. Off, it stands in the send button's place on an empty message and turns voice mode on. On, it
	is a pill, and a press ends voice mode, with a button before it that mutes the microphone.
-->
<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { AudioLines, Mic, MicOff } from '@lucide/svelte';
	import { VOICE_MODE_TEXT } from '#lib/constants/index.ts';

	interface Props {
		disabled?: boolean;
		isMuted?: boolean;
		isOn?: boolean;
		onEnd?: () => void;
		onEnter?: () => void;
		onToggleMute?: () => void;
	}

	let {
		disabled = false,
		isMuted = false,
		isOn = false,
		onEnd,
		onEnter,
		onToggleMute
	}: Props = $props();
</script>

{#if isOn}
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					aria-label={isMuted ? VOICE_MODE_TEXT.UNMUTE : VOICE_MODE_TEXT.MUTE}
					aria-pressed={isMuted}
					class="size-8 rounded-full p-0 max-md:size-9"
					onclick={onToggleMute}
					type="button"
					variant={isMuted ? 'danger-secondary' : 'ghost'}
				>
					{#if isMuted}
						<MicOff class="size-icon-md" />
					{:else}
						<Mic class="size-icon-md" />
					{/if}
				</Button>
			{/snippet}
		</Tooltip.Trigger>

		<Tooltip.Content>
			<p>{isMuted ? VOICE_MODE_TEXT.UNMUTE : VOICE_MODE_TEXT.MUTE}</p>
		</Tooltip.Content>
	</Tooltip.Root>

	<Button
		aria-label={VOICE_MODE_TEXT.END_LABEL}
		class="h-8 gap-1.5 rounded-full px-3 max-md:h-9"
		onclick={onEnd}
		type="button"
		variant="secondary"
	>
		{VOICE_MODE_TEXT.END}
	</Button>
{:else}
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					class="size-9 rounded-full p-0 md:size-8"
					{disabled}
					onclick={onEnter}
					type="button"
				>
					<span class="sr-only">{VOICE_MODE_TEXT.ENTER}</span>

					<AudioLines class="size-icon-md" />
				</Button>
			{/snippet}
		</Tooltip.Trigger>

		<Tooltip.Content class="max-w-64">
			<p>{VOICE_MODE_TEXT.ENTER_HINT}</p>
		</Tooltip.Content>
	</Tooltip.Root>
{/if}
