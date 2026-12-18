/**
 * Voice input for the chat form.
 *
 * Resolves what the microphone does for the conversation's model (dictation, or nothing,
 * see resolveVoiceMode) and runs a recording: live levels, and on stop
 * either the dictated text or, for voice mode, a voice message attachment, whose
 * transcript follows. Writing the text into the message is createDictation()'s; this
 * adds what is the chat form's own around it.
 * A voice message's live text shows as the empty message box's placeholder; focusing
 * the box makes it editable text there until the recording stops, when it goes with
 * the clip (edited, as its transcript).
 */

import {
	createDictation,
	describeMicrophoneError,
	MicrophoneWarmup,
	VoiceCaptureError,
	type VoiceRecorderStatus,
	type VoiceSessionOptions,
	type VoiceSessionResult
} from '@ggml-org/llama-voice';
import {
	SETTINGS_KEYS,
	VOICE_CLIP_EXTENSION,
	VOICE_CLIP_ID_LENGTH,
	VOICE_CLIP_NAME_PREFIX,
	VOICE_MODE_CONSTRAINTS,
	VOICE_MODE_MESSAGE,
	VOICE_MODE_WARMUP_MS,
	VOICE_SEPARATE_MODEL_HINT_LOCALSTORAGE_KEY,
	VOICE_WARMUP_REST_MS
} from '#lib/constants/index.ts';
import { BooleanString, ChatFormVoiceState, MimeTypeAudio, VoiceMode } from '#lib/enums/index.ts';
import { VoiceService } from '#lib/services/voice.service.ts';
import {
	serverStore,
	settingsStore,
	voiceStore,
	voiceTranscriptsStore
} from '#lib/stores/index.ts';
import type { ChatUploadedFile } from '#lib/types/index.ts';
import { sleep, uuid } from '#lib/utils/index.ts';
import { voiceModeLabel } from '#lib/utils/voice-mode.ts';
import { onDestroy } from 'svelte';
import { toast } from 'svelte-sonner';

/** What the form needs of a VoiceRecorder; tests and stories pass a fake. */
export interface VoiceRecorderLike {
	readonly levels: number[];
	readonly live: boolean;
	readonly liveText: string;
	/** The speech stays quiet even at the highest gain; a recorder that cannot tell leaves it out */
	readonly quiet?: boolean;
	readonly status: VoiceRecorderStatus;
	start(options?: VoiceSessionOptions): Promise<void>;
	stop(): Promise<VoiceSessionResult>;
	cancel(): void;
}

interface UseChatFormVoiceOptions {
	recorder: VoiceRecorderLike;
	getValue: () => string;
	/** Writes the message as dictation changes it; not a user edit. */
	setValue: (value: string) => void;
	getCaretOffset: () => number;
	/** Puts the caret after the dictated text once it is final. */
	setCaretOffset: (offset: number) => void;
	addVoiceFile: (file: ChatUploadedFile) => void;
	/** Why the last start failed, for the microphone button; null once one worked. */
	onMicError: (message: string | null) => void;
}

function readHintSeen(): boolean {
	try {
		return localStorage.getItem(VOICE_SEPARATE_MODEL_HINT_LOCALSTORAGE_KEY) === BooleanString.TRUE;
	} catch {
		return false;
	}
}

function writeHintSeen(): void {
	try {
		localStorage.setItem(VOICE_SEPARATE_MODEL_HINT_LOCALSTORAGE_KEY, BooleanString.TRUE);
	} catch {
		// private mode: the hint shows again next time
	}
}

function readAsDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();

		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

export function useChatFormVoice(options: UseChatFormVoiceOptions) {
	const config = $derived(settingsStore.config);
	const isRouter = $derived(serverStore.isRouterMode);
	// what the microphone does for the conversation's model, shared with the model lists
	const resolution = $derived(voiceStore.resolution);
	// a router with a model that hears keeps the button, so it can say where to pick it
	const anyAudioModel = $derived(voiceStore.anyAudioModel);

	let hintSeen = $state(readHintSeen());
	let state = $state<ChatFormVoiceState>(ChatFormVoiceState.IDLE);
	// the mode of the recording under way, fixed when it starts
	let recordingMode = $state<VoiceMode>(VoiceMode.UNAVAILABLE);
	// the recording is a voice mode turn, started by the send button
	let isVoiceModeTurn = $state(false);
	// bumped when the dictation changes, so the getters that read it follow
	let dictationVersion = $state(0);
	// bumped by cancel, so a recording still starting or stopping is dropped
	let generation = 0;
	// the pointer or the focus is on the microphone button, see prepare
	let preparing = false;
	// waits for the pointer or the focus to rest on the button, see prepare
	let restTimer: ReturnType<typeof setTimeout> | undefined;

	const warmup = new MicrophoneWarmup();
	const dictation = createDictation({
		getCaretOffset: options.getCaretOffset,
		getValue: options.getValue,
		onChange: () => dictationVersion++,
		onError: (error) =>
			toast.error(
				VoiceService.failureReason(error) ??
					(error instanceof Error ? error.message : VOICE_MODE_MESSAGE.transcriptionFailed)
			),
		setCaretOffset: options.setCaretOffset,
		setValue: options.setValue
	});
	const recorder = options.recorder;
	const unavailableReason = $derived(
		resolution.mode === VoiceMode.UNAVAILABLE ? resolution.reason : null
	);
	const hint = $derived(
		resolution.mode === VoiceMode.DICTATION && resolution.separateModel && !hintSeen
			? VOICE_MODE_MESSAGE.separateModelHint
			: null
	);

	/**
	 * A voice message's live text moves from the placeholder into the message, as text the
	 * user can edit, and what is said next follows it there.
	 */
	function adoptLiveText() {
		if (recordingMode !== VoiceMode.VOICE_MESSAGE || dictation.active) return;

		if (state !== ChatFormVoiceState.STARTING && state !== ChatFormVoiceState.RECORDING) return;

		dictation.begin({ at: options.getValue().length, keepsEdits: true });
		dictation.write(recorder?.liveText ?? '');
		options.setCaretOffset(dictation.end);
	}

	/** The session options of a recording started now: the settings, the server and the mode. */
	async function wiringFor(mode: VoiceMode, model: string | null, forVoiceMode = false) {
		const isVoiceMessage = mode === VoiceMode.VOICE_MESSAGE;
		const transcribe = !isVoiceMessage || config[SETTINGS_KEYS.VOICE_TRANSCRIBE_MESSAGES] !== false;
		const wiring = await VoiceService.sessionOptions(config, {
			isRouter,
			model,
			transcribe
		});

		// a voice mode clip waits for speech and for the pause after it: neither silence is kept
		if (forVoiceMode) {
			return {
				...wiring,
				capture: { ...wiring.capture, constraints: VOICE_MODE_CONSTRAINTS, trimSilence: true }
			};
		}

		// the microphone button records the raw signal, as the microphone gives it
		return { ...wiring, capture: { ...wiring.capture, boost: false } };
	}

	/**
	 * Opens the microphone once the pointer or the focus rests on its button, if the page may
	 * already use it: by the click it has settled, so the first words are not quiet, and the
	 * recording starts at once. Each call (the pointer moving on the button) waits again, so
	 * a pointer only passing over opens nothing. Let go shortly after it leaves (unprepare).
	 */
	function prepare() {
		if (!recorder || state !== ChatFormVoiceState.IDLE || resolution.mode === VoiceMode.UNAVAILABLE)
			return;

		preparing = true;
		clearTimeout(restTimer);
		restTimer = setTimeout(() => void openWarm(), VOICE_WARMUP_REST_MS);
	}

	async function openWarm() {
		if (
			!preparing ||
			state !== ChatFormVoiceState.IDLE ||
			resolution.mode === VoiceMode.UNAVAILABLE
		)
			return;

		const wiring = await wiringFor(resolution.mode, resolution.transcriptionModel);

		// the pointer may have left meanwhile, and a press asks for its own microphone
		if (preparing && state === ChatFormVoiceState.IDLE) warmup.open(wiring.capture);
	}

	function unprepare() {
		preparing = false;
		clearTimeout(restTimer);
		warmup.release();
	}

	/**
	 * Starts a recording: dictation, or a voice message for voice mode, whose start `holdStart` can
	 * hold (see VoiceSessionOptions). Resolves false when it cannot record (no microphone, an error
	 * shown to the user); a recording cancelled while it starts is no failure.
	 */
	async function start(voiceMode?: { holdStart: () => boolean }): Promise<boolean> {
		const forVoiceMode = voiceMode !== undefined;
		const target = forVoiceMode ? voiceStore.voiceModeResolution : resolution;

		if (!recorder || target.mode === VoiceMode.UNAVAILABLE) return false;

		if (state !== ChatFormVoiceState.IDLE) return true;

		const mode = target.mode;
		const model = target.transcriptionModel;

		if (!forVoiceMode && hint) {
			hintSeen = true;
			writeHintSeen();
		}

		recordingMode = mode;
		isVoiceModeTurn = forVoiceMode;
		state = ChatFormVoiceState.STARTING;

		if (mode === VoiceMode.DICTATION) dictation.begin();

		const run = ++generation;

		clearTimeout(restTimer);

		try {
			const wiring = await wiringFor(mode, model, forVoiceMode);
			// the microphone the hover opened, when it is open for the same options
			const stream = await warmup.take(wiring.capture);

			// cancelled while the microphone opened
			if (run !== generation) {
				for (const track of stream?.getTracks() ?? []) track.stop();

				return true;
			}

			await recorder.start({
				...wiring,
				capture: { ...wiring.capture, ...(stream ? { stream } : {}) },
				holdStart: voiceMode?.holdStart,
				// a voice message's text reaches the message only once the user made it editable
				onText: (text) => dictation.write(text),
				// voice mode may wait long for speech: the silence before it is let go
				startOnSpeech: forVoiceMode
			});
		} catch (error) {
			if (run !== generation) return true;

			state = ChatFormVoiceState.IDLE;
			dictation.cancel();

			const message =
				error instanceof VoiceCaptureError ? error.message : describeMicrophoneError(error);

			options.onMicError(message);
			toast.error(message);

			return false;
		}

		// voice mode shows as starting until the browser's processing has settled
		if (forVoiceMode) await sleep(VOICE_MODE_WARMUP_MS);

		// cancelled meanwhile: the recorder dropped its own session
		if (run !== generation) return true;

		options.onMicError(null);
		state = ChatFormVoiceState.RECORDING;

		return true;
	}

	async function stop() {
		if (!recorder || state !== ChatFormVoiceState.RECORDING) return;

		const run = generation;
		const mode = recordingMode;

		let result: VoiceSessionResult;

		try {
			result = await recorder.stop();
		} catch (error) {
			console.error('Failed to stop the recording:', error);
			dictation.cancel();
			state = ChatFormVoiceState.IDLE;

			return;
		}

		if (run !== generation) return;

		if (mode === VoiceMode.VOICE_MESSAGE) {
			// the clip carries the text from here: what the user edited is its transcript
			const taken = dictation.take();

			state = ChatFormVoiceState.IDLE;
			await attachVoiceMessage(result, taken?.userEdited ? taken.text : null);

			return;
		}

		// with live text the message already shows it and can be edited, while the whole
		// recording is transcribed once more to refine it; otherwise wait for the text
		state =
			result.transcript && !result.liveText
				? ChatFormVoiceState.TRANSCRIBING
				: ChatFormVoiceState.IDLE;
		await dictation.finish(result);

		if (run === generation) state = ChatFormVoiceState.IDLE;
	}

	async function attachVoiceMessage(
		{ clip, transcript }: VoiceSessionResult,
		edited: string | null = null
	) {
		const name = `${VOICE_CLIP_NAME_PREFIX}${Date.now()}-${uuid().slice(0, VOICE_CLIP_ID_LENGTH)}${VOICE_CLIP_EXTENSION}`;
		const file = new File([clip.blob], name, { type: MimeTypeAudio.WAV });

		if (transcript) voiceTranscriptsStore.track(name, transcript);

		if (edited !== null) voiceTranscriptsStore.setTranscript(name, edited);

		options.addVoiceFile({
			file,
			id: uuid(),
			name,
			preview: await readAsDataUrl(clip.blob),
			size: file.size,
			type: MimeTypeAudio.WAV,
			voice: { durationMs: clip.durationMs, peaks: clip.peaks }
		});
	}

	/** Drops the recording and any text it dictated. */
	function cancel() {
		generation++;
		recorder?.cancel();
		dictation.cancel();
		state = ChatFormVoiceState.IDLE;
	}

	/** Follows an edit the user typed while dictation writes into the message. */
	function handleUserInput() {
		dictation.edited();
	}

	onDestroy(() => {
		preparing = false;
		clearTimeout(restTimer);
		warmup.drop();

		if (state !== ChatFormVoiceState.IDLE) cancel();
	});

	return {
		adoptLiveText,
		cancel,
		handleUserInput,
		get hint() {
			return hint;
		},
		/** A recording (or its dictated text) is under way: the form shows the recording bar. */
		get isActive() {
			return state !== ChatFormVoiceState.IDLE;
		},
		/** The dictated text shown is still being refined by a pass over the whole recording. */
		get isRefining() {
			void dictationVersion;

			return dictation.refining;
		},
		/** A voice mode turn records: a voice message, or dictation for a model that does not hear. */
		get isVoiceModeTurn() {
			return state !== ChatFormVoiceState.IDLE && isVoiceModeTurn;
		},
		/** What the microphone button says it will do. */
		get label() {
			return voiceModeLabel(resolution);
		},
		get levels() {
			return recorder?.levels ?? [];
		},
		/** Text streaming while a voice message is recorded, shown under the waveform. */
		get liveCaption() {
			void dictationVersion;

			// once made editable, the text is in the message instead
			return recordingMode === VoiceMode.VOICE_MESSAGE && !dictation.active
				? (recorder?.liveText ?? '')
				: '';
		},
		get mode() {
			return state === ChatFormVoiceState.IDLE ? resolution.mode : recordingMode;
		},
		/** The pointer or the focus is on the microphone button: see prepare(). */
		prepare,
		/**
		 * Dictation's speech is too quiet even at the highest gain: the form says so. A voice mode
		 * turn is not told, as it is silent while the speaker does not talk.
		 */
		get quiet() {
			return (
				state === ChatFormVoiceState.RECORDING && !isVoiceModeTurn && (recorder?.quiet ?? false)
			);
		},
		get resolution() {
			return resolution;
		},
		/** Resolves once the text in the message is final, at once when nothing is refining it. */
		settled(): Promise<void> {
			return dictation.settled();
		},
		/** Whether the form shows a microphone button at all. */
		get showButton() {
			return resolution.mode !== VoiceMode.UNAVAILABLE || anyAudioModel;
		},
		start,
		get state() {
			return state;
		},
		stop,
		get unavailableReason() {
			return unavailableReason;
		},
		/** The pointer or the focus left the microphone button without a press. */
		unprepare
	};
}
