<script lang="ts" module>
	import { demoClip } from '../../voice/fixtures';
	import ChatFormVoiceStoryHost from './ChatFormVoiceStoryHost.svelte';
	import {
		FORM_CLASS,
		modelServerProps,
		resetPointerEvents,
		seedStores,
		ServerRole
	} from './fixtures';
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { SETTINGS_KEYS, VOICE_MODE_MESSAGE, VOICE_MODE_TEXT } from '#lib/constants/index.ts';
	import { voiceStore } from '#lib/stores/index.ts';
	import { expect, waitFor } from 'storybook/test';

	const { Story } = defineMeta({
		beforeEach: resetPointerEvents,
		component: ChatFormVoiceStoryHost,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/Chat/ChatForm/Voice'
	});

	const SCRIPT = 'What is the difference between a KV cache and a prompt cache';

	function audioServer() {
		const restore = seedStores({
			config: { [SETTINGS_KEYS.VOICE_TRANSCRIBE_MESSAGES]: true },
			serverProps: modelServerProps({ modalities: { audio: true, video: false, vision: true } }),
			serverRole: ServerRole.MODEL
		});

		// voice mode is one switch for the app: a story that turns it on must not start the next one in it
		return () => {
			restore();
			voiceStore.endVoiceMode();
		};
	}

	function voiceChip(): ChatUploadedFile {
		const clip = demoClip(6, 2);

		return {
			file: new File([], 'voice-demo.wav', { type: 'audio/wav' }),
			id: 'voice-demo',
			name: 'voice-demo.wav',
			preview: clip.src,
			size: 96000,
			type: 'audio/wav',
			voice: { durationMs: clip.durationMs, peaks: clip.peaks }
		};
	}
</script>

<!-- a model with audio input, an empty message: the microphone dictates, voice mode takes the send button's place -->
<Story args={{ class: FORM_CLASS }} beforeEach={audioServer} name="Idle" />

<!-- voice mode: a voice message records, its live text in the empty message box, and the End pill shows -->
<Story
	args={{ class: FORM_CLASS, script: SCRIPT }}
	beforeEach={audioServer}
	name="VoiceMode"
	play={async ({ canvas, canvasElement, userEvent }) => {
		await userEvent.click(canvas.getByRole('button', { name: VOICE_MODE_TEXT.ENTER }));

		await expect(
			await canvas.findByRole('button', { name: VOICE_MODE_TEXT.END_LABEL })
		).toBeInTheDocument();
		// the live text shows as the empty message box's placeholder, the message stays empty
		await waitFor(
			() => expect(canvasElement.querySelector('.cm-placeholder')).toHaveTextContent(/What is the/),
			{ timeout: 3000 }
		);
	}}
/>

<!-- dictation: the text appears in the message as it is spoken -->
<Story
	args={{ class: FORM_CLASS, script: SCRIPT }}
	beforeEach={audioServer}
	name="RecordingDictation"
	play={async ({ canvas, userEvent }) => {
		const mic = canvas.getAllByRole('button', { name: VOICE_MODE_MESSAGE.dictate });

		await userEvent.click(mic[mic.length - 1]);

		await expect(await canvas.findByText(VOICE_MODE_MESSAGE.dictating)).toBeInTheDocument();
		await waitFor(() => expect(canvas.getByRole('textbox')).toHaveTextContent('What is the'), {
			timeout: 3000
		});
	}}
/>

<Story
	args={{ class: FORM_CLASS, uploadedFiles: [voiceChip()] }}
	beforeEach={audioServer}
	name="WithVoiceMessage"
/>
