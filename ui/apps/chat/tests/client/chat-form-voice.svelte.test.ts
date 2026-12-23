// Guards voice input in the chat form, with a fake recorder in place of the microphone:
// the microphone, which dictates, and voice mode on the send button, which records voice
// messages; the recording row, dictated text written into the message around what the user
// types, and a voice message whose transcript comes later.

import { conversation, modelServerProps, seedStores } from '../stories/chat/form/fixtures';
import { deferred, FakeVoiceRecorder } from '../stories/voice/fake-voice-recorder.svelte';
import ChatFormVoiceTestWrapper from './components/ChatFormVoiceTestWrapper.svelte';
import { EditorView } from '@codemirror/view';
import { VoiceTranscriptStatus } from '@ggml-org/llama-ui/voice';
import { VOICE_LEVELS_INTERVAL_MS, VoiceRecorderStatus } from '@ggml-org/llama-voice';
import {
	SETTINGS_KEYS,
	VOICE_AUTO_SEND_PAUSE_MS,
	VOICE_CLIP_EXTENSION,
	VOICE_CLIP_NAME_PREFIX,
	VOICE_MENU_TEXT,
	VOICE_MODE_CONSTRAINTS,
	VOICE_MODE_MESSAGE,
	VOICE_MODE_MIN_SPEECH_MS,
	VOICE_MODE_TEXT,
	VOICE_MODE_WARMUP_MS,
	VOICE_WARMUP_REST_MS
} from '#lib/constants/index.ts';
import { MimeTypeAudio, ServerRole } from '#lib/enums/index.ts';
import { conversationsStore, voiceStore, voiceTranscriptsStore } from '#lib/stores/index.ts';
import { parseFilesToMessageExtras } from '#lib/utils/browser-only.ts';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

let restore: (() => void) | undefined;

afterEach(() => {
	restore?.();
	restore = undefined;
	// voice mode is one switch for the app: a test that leaves it on would start the next one in it
	voiceStore.endVoiceMode();
});

function seed(audio: boolean, config: Record<string, unknown> = {}) {
	restore = seedStores({
		config: { ...config, [SETTINGS_KEYS.VOICE_TRANSCRIBE_MESSAGES]: true },
		serverProps: modelServerProps({ modalities: { audio, video: false, vision: false } }),
		serverRole: ServerRole.MODEL
	});
}

/** A voice message already in the form, as the fake recorder records one. */
async function voiceClipFile(): Promise<ChatUploadedFile> {
	const { clip } = await new FakeVoiceRecorder().stop();
	const name = `${VOICE_CLIP_NAME_PREFIX}test${VOICE_CLIP_EXTENSION}`;

	return {
		file: new File([clip.blob], name, { type: MimeTypeAudio.WAV }),
		id: name,
		name,
		preview: URL.createObjectURL(clip.blob),
		size: clip.blob.size,
		type: MimeTypeAudio.WAV,
		voice: { durationMs: clip.durationMs, peaks: clip.peaks }
	};
}

async function renderForm({ files = [] as ChatUploadedFile[], isLoading = false } = {}) {
	const recorder = new FakeVoiceRecorder();
	const state = $state({ files, sent: 0, stopped: 0, value: '' });
	const screen = render(ChatFormVoiceTestWrapper, { isLoading, state, voiceRecorder: recorder });

	await tick();

	const content = screen.container.querySelector<HTMLElement>('.cm-content');
	const editor = content && EditorView.findFromDOM(content);

	if (!editor) throw new Error('editor not rendered');

	// an edit as typing makes it: reported to the form like a keystroke
	const type = (at: number, text: string) =>
		editor.dispatch({ changes: { from: at, insert: text }, userEvent: 'input.type' });
	const recordingRow = () => screen.container.querySelector('[data-slot="voice-recording-bar"]');
	const placeholder = () => screen.container.querySelector('.cm-placeholder')?.textContent;
	// the tooltip's trigger wraps the microphone and takes its name, so the button is the inner one
	const mic = () => screen.getByRole('button', { name: VOICE_MODE_MESSAGE.dictate }).last();
	const voiceMode = () => screen.getByRole('button', { exact: true, name: VOICE_MODE_TEXT.ENTER });
	const endVoiceMode = () =>
		screen.getByRole('button', { exact: true, name: VOICE_MODE_TEXT.END_LABEL });
	const send = () => screen.getByRole('button', { exact: true, name: 'Send' });
	// voice mode listens once its microphone warmed up: the beam shows
	const voiceModeReady = () =>
		expect
			.poll(() => screen.container.querySelector('[data-slot="voice-beam"]'), {
				timeout: VOICE_MODE_WARMUP_MS * 2
			})
			.not.toBeNull();
	const stop = () => screen.getByRole('button', { exact: true, name: 'Stop' });

	return {
		editor,
		endVoiceMode,
		mic,
		placeholder,
		recorder,
		recordingRow,
		screen,
		send,
		state,
		stop,
		type,
		voiceMode,
		voiceModeReady
	};
}

/** Whether `first` comes before `second` in the page. */
function isBefore(first: Element, second: Element): boolean {
	return !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe('the microphone', () => {
	it('dictates, also for a model with audio input', async () => {
		seed(true);

		const { mic, recorder, state } = await renderForm();

		await expect.element(mic()).toBeEnabled();
		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(recorder.options?.startOnSpeech).toBe(false);

		recorder.say('Hello');
		await expect.poll(() => state.value).toBe('Hello');
	});

	it('opens microphone and language options from the dictation context menu', async () => {
		seed(true);

		const { mic, screen } = await renderForm();

		mic()
			.element()
			.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

		await expect.element(screen.getByRole('menu')).toBeVisible();
		await expect
			.element(screen.getByText(VOICE_MENU_TEXT.MICROPHONE, { exact: true }))
			.toBeVisible();
		await expect.element(screen.getByText(VOICE_MENU_TEXT.LANGUAGE, { exact: true })).toBeVisible();
	});

	it('stands before the voice mode button on an empty message, a quieter button than it', async () => {
		seed(true);

		const { mic, voiceMode } = await renderForm();

		await expect.element(mic()).toBeEnabled();
		await expect.element(voiceMode()).toBeEnabled();
		expect(mic().element().getAttribute('data-variant')).toBe('tertiary');
		expect(isBefore(mic().element(), voiceMode().element())).toBe(true);
	});

	it('stays beside the send button once the message has text, and dictates more', async () => {
		seed(true);

		const { mic, recorder, send, state, type } = await renderForm();

		type(0, 'Hello');
		await expect.poll(() => state.value).toBe('Hello');
		await expect.element(send()).toBeEnabled();

		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		recorder.say('there');
		await expect.poll(() => state.value).toContain('there');
		expect(state.value).toContain('Hello');
	});

	it('stays in its place while a reply streams, with stop where send was', async () => {
		seed(true);

		const { mic, recorder, stop } = await renderForm({ isLoading: true });

		await expect.element(stop()).toBeEnabled();
		await expect.element(mic()).toBeEnabled();

		// stop takes the send button's place at the end of the row, after the microphone
		expect(isBefore(mic().element(), stop().element())).toBe(true);
		expect(stop().element().parentElement?.lastElementChild).toBe(stop().element());

		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
	});

	it('leaves the send button on a single-model server without audio input', async () => {
		seed(false);

		const { screen, send, voiceMode } = await renderForm();

		await expect.element(send()).toBeInTheDocument();
		await expect.element(voiceMode()).not.toBeInTheDocument();
		expect(screen.container.innerHTML).not.toContain(VOICE_MODE_MESSAGE.dictate);
	});

	it('does not stand beside the send button without voice input', async () => {
		seed(false);

		const { screen, send, state, type } = await renderForm();

		type(0, 'Hello');
		await expect.poll(() => state.value).toBe('Hello');
		await expect.element(send()).toBeEnabled();
		expect(screen.container.innerHTML).not.toContain(VOICE_MODE_MESSAGE.voiceMessage);
		expect(screen.container.innerHTML).not.toContain(VOICE_MODE_MESSAGE.dictate);
	});
});

describe('voice mode', () => {
	it('stands in place of the send button on an empty message, for a model with audio input', async () => {
		seed(true);

		const { send, state, type, voiceMode } = await renderForm();

		await expect.element(voiceMode()).toBeEnabled();
		await expect.element(send()).not.toBeInTheDocument();

		// the send button comes back once there is something to send
		type(0, 'Hello');
		await expect.poll(() => state.value).toBe('Hello');
		await expect.element(send()).toBeEnabled();
		await expect.element(voiceMode()).not.toBeInTheDocument();
	});

	it('goes between the microphone and stop while a reply streams', async () => {
		seed(true);

		const { mic, stop, voiceMode } = await renderForm({ isLoading: true });

		await expect.element(mic()).toBeEnabled();
		await expect.element(voiceMode()).toBeEnabled();
		await expect.element(stop()).toBeEnabled();
		expect(isBefore(mic().element(), voiceMode().element())).toBe(true);
		expect(isBefore(voiceMode().element(), stop().element())).toBe(true);
	});

	it('records a voice message that waits for speech, with the browser call processing', async () => {
		seed(true);

		const { endVoiceMode, mic, placeholder, recorder, recordingRow, voiceMode } =
			await renderForm();

		await voiceMode().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(recorder.options).toMatchObject({
			capture: { constraints: VOICE_MODE_CONSTRAINTS, trimSilence: true },
			startOnSpeech: true
		});
		expect(recorder.options?.holdStart).toBeTypeOf('function');

		// the End pill shows in place of the button, the waveform as in dictation, no microphone
		await expect.element(endVoiceMode()).toBeEnabled();
		await expect.element(mic()).not.toBeInTheDocument();
		await expect.poll(recordingRow).toBeTruthy();
		await expect.poll(placeholder).toBe(VOICE_MODE_TEXT.LISTENING);
	});

	it('sends one turn at a pause and opens the microphone again', async () => {
		seed(true);

		const { recorder, state, voiceMode, voiceModeReady } = await renderForm();
		const start = vi.spyOn(recorder, 'start');
		const hold = async (level: number, ms: number) => {
			for (let elapsed = 0; elapsed < ms; elapsed += VOICE_LEVELS_INTERVAL_MS) {
				recorder.setLevels([level]);
				await tick();
			}
		};

		await voiceMode().click();
		await voiceModeReady();
		await hold(1, VOICE_MODE_MIN_SPEECH_MS);
		expect(state.sent).toBe(0);
		await hold(0, VOICE_AUTO_SEND_PAUSE_MS);
		await expect.poll(() => state.sent).toBe(1);
		await expect.poll(() => start.mock.calls.length).toBe(2);
		expect(state.files).toHaveLength(1);
	});

	it('drops a turn still stopping when another chat opens and leaves its draft alone', async () => {
		seed(true);

		const reset = seedStores({ activeConversation: null });

		try {
			const { recorder, send, state, voiceMode, voiceModeReady } = await renderForm();
			const pending = deferred<Awaited<ReturnType<typeof recorder.stop>>>();
			const result = await recorder.stop();
			const stop = vi.spyOn(recorder, 'stop').mockReturnValueOnce(pending.promise);

			await voiceMode().click();
			await voiceModeReady();
			await send().click();
			expect(stop).toHaveBeenCalledOnce();
			conversationsStore.activeConversation = conversation;
			await tick();
			state.value = 'Draft in the other chat';
			pending.resolve(result);

			await expect.poll(() => recorder.cancelled).toBe(1);
			await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
			expect(state.files).toHaveLength(0);
			expect(state.sent).toBe(0);
			expect(state.value).toBe('Draft in the other chat');
		} finally {
			reset();
		}
	});

	it('ends on End or Escape, dropping what it records', async () => {
		seed(true);

		const { endVoiceMode, recorder, voiceMode } = await renderForm();

		await voiceMode().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		await endVoiceMode().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.IDLE);
		expect(recorder.cancelled).toBe(1);

		await voiceMode().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.IDLE);
		expect(recorder.cancelled).toBe(2);
		await expect.element(voiceMode()).toBeEnabled();
	});

	it('mutes the microphone and goes on, also while it warms up, and starts unmuted next time', async () => {
		seed(true);

		const { endVoiceMode, placeholder, recorder, screen, voiceMode } = await renderForm();
		const mute = () => screen.getByRole('button', { exact: true, name: VOICE_MODE_TEXT.MUTE });
		const unmute = () => screen.getByRole('button', { exact: true, name: VOICE_MODE_TEXT.UNMUTE });

		await voiceMode().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		// still warming up: the cancelled start does not end voice mode
		await mute().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.IDLE);
		await expect.element(unmute()).toBeInTheDocument();
		await expect.poll(placeholder).toBe(VOICE_MODE_TEXT.MUTED);
		// the row stays, its waveform at rest
		expect(document.querySelector('[data-slot="voice-recording-bar"]')).not.toBeNull();

		await unmute().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);

		await mute().click();
		await endVoiceMode().click();
		await voiceMode().click();
		await expect.element(mute()).toBeInTheDocument();
	});
});

describe('a pointer on the microphone', () => {
	/** Lets the page use the microphone without asking, with a live stream as the device. */
	function grantMicrophone() {
		const context = new AudioContext();
		const stream = context.createMediaStreamDestination().stream;
		const query = vi
			.spyOn(navigator.permissions, 'query')
			.mockResolvedValue({ state: 'granted' } as PermissionStatus);
		const getUserMedia = vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockResolvedValue(stream);
		const previous = restore;

		restore = () => {
			previous?.();
			query.mockRestore();
			getUserMedia.mockRestore();
			void context.close();
		};

		return { getUserMedia, stream };
	}

	it('opens the microphone ahead of the press, and the recording takes it', async () => {
		seed(true);

		const { getUserMedia, stream } = grantMicrophone();
		const { mic, recorder } = await renderForm();

		await mic().hover();
		await expect.poll(() => getUserMedia.mock.calls.length).toBe(1);

		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect((recorder.options?.capture as { stream?: MediaStream }).stream).toBe(stream);
		// handed over, not asked for again
		expect(getUserMedia).toHaveBeenCalledOnce();
	});

	it('lets the microphone go when the pointer leaves without a press', async () => {
		seed(true);

		const { getUserMedia, stream } = grantMicrophone();
		const { mic } = await renderForm();

		await mic().hover();
		await expect.poll(() => getUserMedia.mock.calls.length).toBe(1);

		await userEvent.unhover(mic());
		await expect.poll(() => stream.getAudioTracks()[0].readyState, { timeout: 4000 }).toBe('ended');
	});

	it('lets the microphone go when the recording is cancelled while it opens', async () => {
		seed(true);

		const { getUserMedia, stream } = grantMicrophone();
		const opening = deferred<MediaStream>();

		getUserMedia.mockReturnValueOnce(opening.promise);

		const { mic, recorder } = await renderForm();

		await mic().hover();
		await expect.poll(() => getUserMedia.mock.calls.length).toBe(1);
		await mic().click();
		await userEvent.keyboard('{Escape}');

		opening.resolve(stream);

		await expect.poll(() => stream.getAudioTracks()[0].readyState).toBe('ended');
		expect(recorder.status).toBe(VoiceRecorderStatus.IDLE);
	});
});

describe('while a reply streams', () => {
	it('offers to send what is dictated as soon as its first words are in the message', async () => {
		seed(true);

		const { mic, recorder, send, state, stop, voiceMode } = await renderForm({ isLoading: true });

		recorder.transcript = Promise.resolve('And one more thing');
		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);

		await expect.element(voiceMode()).not.toBeInTheDocument();

		// nothing said yet: nothing to send, the reply's stop button stays
		await expect.element(stop()).toBeInTheDocument();
		await expect.element(send()).not.toBeInTheDocument();

		recorder.say('And one more thing');
		await expect.poll(() => state.value).toBe('And one more thing');

		await send().click();
		await expect.poll(() => state.sent).toBe(1);
	});

	it('offers to send what voice mode records once its live text shows', async () => {
		seed(true);

		const { recorder, send, voiceMode } = await renderForm({ isLoading: true });

		await voiceMode().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(recorder.options?.startOnSpeech).toBe(true);
		await expect.element(send()).not.toBeInTheDocument();

		recorder.say('What about tomorrow');
		await expect.element(send()).toBeEnabled();
	});

	it('keeps the microphone beside the send button once a voice message is in the form', async () => {
		seed(true);

		const { mic, send, stop, voiceMode } = await renderForm({
			files: [await voiceClipFile()],
			isLoading: true
		});

		await expect.element(send()).toBeEnabled();
		await expect.element(mic()).toBeEnabled();
		expect(isBefore(mic().element(), send().element())).toBe(true);
		await expect.element(stop()).not.toBeInTheDocument();
		await expect.element(voiceMode()).not.toBeInTheDocument();
	});

	it('drops the recording on Escape, and the reply goes on', async () => {
		seed(true);

		const { mic, recorder, recordingRow, state } = await renderForm({ isLoading: true });

		await mic().click();
		await expect.poll(recordingRow).toBeTruthy();

		await userEvent.keyboard('{Escape}');
		await expect.poll(recordingRow).toBeNull();
		expect(recorder.cancelled).toBe(1);
		expect(state.stopped).toBe(0);
	});
});

describe('recording', () => {
	it('asks for the raw microphone', async () => {
		seed(true);

		const { mic, recorder } = await renderForm();

		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(recorder.options?.capture).not.toHaveProperty('constraints');
	});

	it('dictates the raw microphone, and boosts quiet speech in voice mode unless the setting is off', async () => {
		seed(true);

		const boosted = await renderForm();

		await boosted.mic().click();
		await expect.poll(() => boosted.recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(boosted.recorder.options?.capture).toMatchObject({ boost: false });
		boosted.screen.unmount();
		restore?.();

		seed(true);

		const talk = await renderForm();

		await talk.voiceMode().click();
		await expect.poll(() => talk.recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(talk.recorder.options?.capture).toMatchObject({ boost: true });
		talk.screen.unmount();
		restore?.();
		voiceStore.endVoiceMode();

		seed(true, { [SETTINGS_KEYS.VOICE_BOOST]: false });

		const plain = await renderForm();

		await plain.voiceMode().click();
		await expect.poll(() => plain.recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(plain.recorder.options?.capture).toMatchObject({ boost: false });
	});

	it('says when the microphone is too quiet without moving the form, and stops once it is not', async () => {
		seed(true);

		const { mic, recorder, screen } = await renderForm();

		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		expect(screen.container.innerHTML).not.toContain(VOICE_MODE_MESSAGE.tooQuiet);

		recorder.setQuiet(true);
		// inside the recording row, so the form keeps its height: read out, and shown above it
		await expect
			.element(screen.getByRole('status').filter({ hasText: VOICE_MODE_MESSAGE.tooQuiet }))
			.toBeInTheDocument();
		await expect
			.poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? '')
			.toContain(VOICE_MODE_MESSAGE.tooQuiet);

		recorder.setQuiet(false);
		await expect
			.poll(() => screen.container.querySelector('[data-slot="voice-recording-bar-warning"]'))
			.toBeNull();
	});

	it('shows the live waveform with cancel and stop, and Escape drops it', async () => {
		seed(true);

		const { mic, recorder, recordingRow, screen } = await renderForm();

		await mic().click();
		await expect.poll(recordingRow).toBeTruthy();

		recorder.setLevels(Array.from({ length: 48 }, (_, i) => (i % 5) / 5));
		await tick();

		expect(recordingRow()?.querySelector('[data-slot="voice-waveform-live"]')).toBeTruthy();
		await expect
			.element(screen.getByRole('button', { name: 'Cancel recording' }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole('button', { name: 'Stop recording' }).last())
			.toBeEnabled();

		await userEvent.keyboard('{Escape}');
		await expect.poll(recordingRow).toBeNull();
		expect(recorder.cancelled).toBe(1);
	});
});

describe('dictation', () => {
	it('writes the live text into the message, keeping what is typed around it', async () => {
		seed(true);

		const { mic, recorder, screen, state, type } = await renderForm();
		const transcript = deferred<string>();

		recorder.transcript = transcript.promise;
		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);

		recorder.say('one');
		await expect.poll(() => state.value).toBe('one');

		// typed before and after the dictated text while it streams
		type(0, 'Note: ');
		await expect.poll(() => state.value).toBe('Note: one');
		type(state.value.length, ' (end)');
		recorder.say('one two');
		await expect.poll(() => state.value).toBe('Note: one two (end)');

		await screen.getByRole('button', { name: 'Stop recording' }).last().click();
		transcript.resolve('One, two.');

		await expect.poll(() => state.value).toBe('Note: One, two. (end)');
		expect(state.files).toHaveLength(0);
	});

	it('waits for the text after recording when none streamed, then inserts it', async () => {
		seed(true);

		const { mic, recorder, screen, state } = await renderForm();
		const transcript = deferred<string>();

		recorder.transcript = transcript.promise;
		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		await screen.getByRole('button', { name: 'Stop recording' }).last().click();

		await expect.element(screen.getByText(VOICE_MODE_MESSAGE.transcribing)).toBeInTheDocument();

		transcript.resolve('Hello there');
		await expect.poll(() => state.value).toBe('Hello there');
		expect(state.files).toHaveLength(0);
	});

	it('says the live text is being refined, and a send waits for the refined text', async () => {
		seed(true);

		const { mic, recorder, screen, send, state } = await renderForm();
		const transcript = deferred<string>();

		recorder.transcript = transcript.promise;
		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		recorder.say('I went. To the store.');
		await expect.poll(() => state.value).toBe('I went. To the store.');
		await screen.getByRole('button', { name: 'Stop recording' }).last().click();

		await expect.element(screen.getByText(VOICE_MODE_MESSAGE.refining)).toBeInTheDocument();

		await send().click();
		await expect
			.element(screen.getByText(VOICE_MODE_MESSAGE.sendAfterRefining))
			.toBeInTheDocument();
		expect(state.sent).toBe(0);

		transcript.resolve('I went to the store.');
		await expect.poll(() => state.sent).toBe(1);
		expect(state.value).toBe('I went to the store.');
		expect(screen.container.querySelector('[data-slot="voice-refining"]')).toBeNull();
	});

	it('stops and sends the dictated text in one go', async () => {
		seed(true);

		const { mic, recorder, send, state } = await renderForm();

		recorder.transcript = Promise.resolve('Hello there');
		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		recorder.say('Hello there');

		// the form's own send button stops the recording and sends
		await send().click();
		await expect.poll(() => state.sent).toBe(1);
		expect(state.value).toBe('Hello there');
	});

	it('takes the dictated text back out on cancel', async () => {
		seed(true);

		const { mic, recorder, screen, state } = await renderForm();

		await mic().click();
		await expect.poll(() => recorder.status).toBe(VoiceRecorderStatus.RECORDING);
		recorder.say('never mind');
		await expect.poll(() => state.value).toBe('never mind');

		await screen.getByRole('button', { name: 'Cancel recording' }).click();
		await expect.poll(() => state.value).toBe('');
	});
});

// voice mode records a voice message for a model with audio input; send goes before the pause
describe('a voice message', () => {
	it('turns its live text into text to edit on focus, which goes with the clip when sent', async () => {
		seed(true);

		const { editor, recorder, send, state, voiceMode, voiceModeReady } = await renderForm();

		recorder.transcript = Promise.resolve('model transcript');
		await voiceMode().click();
		await voiceModeReady();
		recorder.say('Hello wrold');

		editor.focus();
		await expect.poll(() => state.value).toBe('Hello wrold');

		// fixed by hand, and what is said next follows it
		editor.dispatch({ changes: { from: 7, insert: 'or', to: 9 }, userEvent: 'input.type' });
		await expect.poll(() => state.value).toBe('Hello world');
		recorder.say('Hello wrold, how are you');
		await expect.poll(() => state.value).toBe('Hello world, how are you');

		await send().click();
		await expect.poll(() => state.sent).toBe(1);
		expect(state.files).toHaveLength(1);
		expect(state.value).toBe('');
		expect(voiceTranscriptsStore.transcriptOf(state.files[0].name)).toBe(
			'Hello world, how are you'
		);
	});

	it('is attached as a voice clip that gets its transcript later', async () => {
		seed(true);

		const { placeholder, recorder, screen, send, state, voiceMode, voiceModeReady } =
			await renderForm();
		const transcript = deferred<string>();

		recorder.transcript = transcript.promise;
		await voiceMode().click();
		await voiceModeReady();

		// streamed text shows in the empty message box as its placeholder, not in the message
		recorder.say('What is the weather on Mars');
		await expect.poll(placeholder).toBe('What is the weather on Mars');
		expect(state.value).toBe('');

		await send().click();
		await expect.poll(() => state.sent).toBe(1);
		expect(state.files).toHaveLength(1);
		// the text now goes with the clip
		await expect.poll(placeholder).not.toBe('What is the weather on Mars');

		const [file] = state.files;

		expect(file.voice).toMatchObject({ durationMs: 2400 });
		expect(file.voice?.peaks).toHaveLength(64);
		expect(state.value).toBe('');
		expect(voiceTranscriptsStore.get(file.name)?.status).toBe(VoiceTranscriptStatus.TRANSCRIBING);

		// drawn as a voice chip, its transcript on the way
		const reveal = () =>
			screen.container.querySelector('[data-slot="chat-attachment-voice"] [data-status]');

		await expect
			.poll(() => reveal()?.getAttribute('data-status'))
			.toBe(VoiceTranscriptStatus.TRANSCRIBING);

		transcript.resolve('What is the weather on Mars?');
		await expect
			.poll(() => voiceTranscriptsStore.transcriptOf(file.name))
			.toBe('What is the weather on Mars?');

		await expect.poll(() => reveal()?.getAttribute('data-status')).toBe(VoiceTranscriptStatus.DONE);

		const { extras } = await parseFilesToMessageExtras($state.snapshot(state.files));

		expect(extras[0]).toMatchObject({
			durationMs: 2400,
			transcript: 'What is the weather on Mars?',
			voice: true
		});

		voiceTranscriptsStore.forget(file.name);
	});
});

// the microphone opens ahead of a press only once the pointer rests on the button
describe('the microphone warm-up', () => {
	function grantMicrophone() {
		const getUserMedia = vi.fn(async () => new MediaStream());
		const spies = [
			vi
				.spyOn(navigator.permissions, 'query')
				.mockResolvedValue({ state: 'granted' } as PermissionStatus),
			vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockImplementation(getUserMedia)
		];

		return { getUserMedia, restore: () => spies.forEach((spy) => spy.mockRestore()) };
	}

	const pointer = (type: string) =>
		new PointerEvent(type, { bubbles: type !== 'pointerenter', pointerType: 'mouse' });

	it('opens nothing for a pointer only passing over the button', async () => {
		seed(true);

		const microphone = grantMicrophone();
		const { mic } = await renderForm();
		const button = mic().element();

		button.dispatchEvent(pointer('pointerenter'));
		button.dispatchEvent(pointer('pointermove'));
		await new Promise((resolve) => setTimeout(resolve, VOICE_WARMUP_REST_MS / 2));
		button.dispatchEvent(pointer('pointerleave'));
		await new Promise((resolve) => setTimeout(resolve, VOICE_WARMUP_REST_MS * 2));

		expect(microphone.getUserMedia).not.toHaveBeenCalled();
		microphone.restore();
	});

	it('opens the microphone once the pointer rests on the button', async () => {
		seed(true);

		const microphone = grantMicrophone();
		const { mic } = await renderForm();
		const button = mic().element();

		button.dispatchEvent(pointer('pointerenter'));

		await expect.poll(() => microphone.getUserMedia.mock.calls.length).toBe(1);

		button.dispatchEvent(pointer('pointerleave'));
		microphone.restore();
	});
});
