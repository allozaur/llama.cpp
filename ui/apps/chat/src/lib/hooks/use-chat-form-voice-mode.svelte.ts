/**
 * Voice mode for the chat form: a talk with the model, in voice messages for a model that hears, in dictated text for
 * one that does not (a model that hears transcribes it). The microphone button stays dictation; this is the send
 * button's voice mode.
 *
 * Once on, it records, sends what was said when the speaker pauses, and listens again, until it is ended. It is one
 * switch for the app: it stays on as other conversations open and ends when the open one is deleted. What is said while
 * a reply streams goes in as a typed message would (steering an agent, or queued for after the reply).
 *
 * It says the reply aloud when a model can speak, unless Settings > Voice turns it off: while it streams when it comes
 * fast enough and is offered no tools, else once it is done. Speech over it stops it; so does the stop action under it.
 */

import {
	StreamedSpeech,
	VOICE_LEVELS_INTERVAL_MS,
	VoiceTurnEvent,
	VoiceTurns
} from '@ggml-org/llama-voice';
import {
	SETTINGS_KEYS,
	VOICE_AUTO_SEND_PAUSE_MS,
	VOICE_MODE_MIN_SPEECH_MS,
	VOICE_MODE_REPLY_WAIT_MS,
	VOICE_MODE_RESTART_SHOWN_AFTER_MS,
	VOICE_MODE_TEXT
} from '#lib/constants/index.ts';
import { ChatFormVoiceState, MessageRole } from '#lib/enums/index.ts';
import type { useChatFormVoice } from '#lib/hooks/use-chat-form-voice.svelte.ts';
import {
	agenticStore,
	conversationsStore,
	settingsStore,
	speechStore,
	voiceStore
} from '#lib/stores/index.ts';
import { replyRootId, spokenReply } from '#lib/utils/index.ts';
import { onDestroy, untrack } from 'svelte';

interface UseChatFormVoiceModeOptions {
	/** The form talks in voice mode; one form on the page does. */
	enabled: boolean;
	voice: ReturnType<typeof useChatFormVoice>;
	/** A reply streams. */
	isLoading: () => boolean;
	/** Stops the recording and sends it with the message. */
	send: () => Promise<void>;
}

export function useChatFormVoiceMode({
	enabled,
	isLoading,
	send,
	voice
}: UseChatFormVoiceModeOptions) {
	const available = $derived(enabled && voiceStore.voiceModeAvailable);
	// one switch for the app: it stays on as other conversations open; where no model can talk in it, it waits
	const isOn = $derived(available && voiceStore.voiceModeOn);

	// a message went out and its reply has not ended yet
	let isAwaitingReply = $state(false);
	// the last turn is on its way into the chat: its text may still be refined, so the next one waits
	let isSending = $state(false);
	let hasReplyStarted = false;
	let replyWait: ReturnType<typeof setTimeout> | undefined;

	// the speaker's turns: they end at a pause, and speech over a reply read aloud stops it
	const turns = new VoiceTurns({
		intervalMs: VOICE_LEVELS_INTERVAL_MS,
		minSpeechMs: VOICE_MODE_MIN_SPEECH_MS,
		pauseMs: VOICE_AUTO_SEND_PAUSE_MS
	});

	// the reply read while it streams
	let streamed: StreamedSpeech | null = null;
	// the last reply before the message sent, so it is not taken for the new one
	let previousReplyId: string | null = null;
	// the reply voice mode reads, as the actions under it know it
	let readingId = $state<string | null>(null);
	// the first recording is warmed up and listens: until then voice mode shows as starting
	let isReady = $state(false);
	// a turn is sent and the microphone opens again for longer than a moment
	let isRestartSlow = $state(false);

	const { player } = speechStore;
	const isMuted = $derived(isOn && voiceStore.voiceModeMuted);
	const isListening = $derived(isOn && !isMuted && voice.isVoiceModeTurn);
	// a reply is read aloud, by voice mode or the action under it: the microphone hears it
	const isPlaying = $derived(speechStore.readingId !== null);

	/** Whether replies are to be read: a model can speak and Settings > Voice does not turn it off. */
	function readsReplies(): boolean {
		return (
			settingsStore.config[SETTINGS_KEYS.VOICE_READ_REPLIES] !== false && speechStore.available
		);
	}

	function startFeed() {
		return player.start(speechStore.synthesize);
	}

	// stops voice mode's own reading; the play action under another reply is left alone
	function stopReading() {
		if (readingId) {
			player.stop();
			speechStore.finish(readingId);
		}

		readingId = null;
		streamed = null;
	}

	function beginReading(id: string) {
		readingId = id;
		speechStore.begin(id);
	}

	// a send that did not go out starts no reply: it is not waited for long
	function waitForReply() {
		clearTimeout(replyWait);
		replyWait = setTimeout(() => {
			if (!hasReplyStarted) isAwaitingReply = false;
		}, VOICE_MODE_REPLY_WAIT_MS);
	}

	async function listen() {
		const holdStart = () => isPlaying || turns.isEchoing;

		if (!(await voice.start({ holdStart }))) end();
	}

	function enter() {
		if (isOn || !available) return;

		voiceStore.enterVoiceMode();
		// in the press, so the browser lets the replies play and the microphone open
		player.unlock();
	}

	function end() {
		voiceStore.endVoiceMode();
	}

	function toggleMute() {
		voiceStore.voiceModeMuted = !voiceStore.voiceModeMuted;
	}

	// the turn under way and the reply it waits for or reads are dropped; voice mode itself goes on
	function dropTurn() {
		isAwaitingReply = false;
		clearTimeout(replyWait);
		stopReading();

		if (voice.isVoiceModeTurn) voice.cancel();
	}

	// voice mode is off, or waits where no model can talk in it
	function stop() {
		dropTurn();
		isReady = false;
	}

	/** Reads the finished reply aloud (the rest of it, when it started early). */
	async function speakReply() {
		const id = replyRootId(conversationsStore.activeMessages);

		// the reply that streamed when the message went out ended: the message's own reply is next
		if (id && id === previousReplyId) return waitForReply();

		const reply =
			readsReplies() && id && !speechStore.wasStopped(id)
				? spokenReply(conversationsStore.activeMessages)
				: null;
		const speech = streamed;

		streamed = null;
		isAwaitingReply = false;

		if (!isOn || !id || !reply) return stopReading();

		if (readingId !== id) beginReading(id);

		await (speech ?? new StreamedSpeech(startFeed)).finish(reply);

		// a new turn, an interruption or the stop action ended the reading meanwhile
		if (readingId !== id) return;

		speechStore.finish(id);
		readingId = null;
	}

	async function sendTurn() {
		previousReplyId = replyRootId(conversationsStore.activeMessages);
		stopReading();
		isAwaitingReply = true;
		// a reply streams already (an agent steered, or the message queued): its end is waited for
		hasReplyStarted = isLoading();

		if (!hasReplyStarted) waitForReply();

		isSending = true;

		try {
			await send();
		} finally {
			isSending = false;
		}
	}

	// the speaker paused: the message goes out; the speaker talked over a reply: it stops
	$effect(() => {
		const level = voice.levels.at(-1) ?? 0;

		if (!isListening || voice.state !== ChatFormVoiceState.RECORDING) {
			turns.reset();

			return;
		}

		untrack(() => (isReady = true));

		const event = turns.push(level, { db: player.outputDb, playing: isPlaying });

		if (event === VoiceTurnEvent.INTERRUPT) untrack(() => speechStore.stop());
		else if (event === VoiceTurnEvent.END) untrack(() => void sendTurn());
	});

	// between turns voice mode goes on looking like it listens, unless the restart takes long
	const isRecording = $derived(voice.state === ChatFormVoiceState.RECORDING);

	$effect(() => {
		isRestartSlow = false;

		if (!isOn || isRecording) return;

		const timer = setTimeout(() => (isRestartSlow = true), VOICE_MODE_RESTART_SHOWN_AFTER_MS);

		return () => clearTimeout(timer);
	});

	// the reply to what was sent starts, then ends
	$effect(() => {
		if (!isAwaitingReply) return;

		if (isLoading()) {
			hasReplyStarted = true;
			clearTimeout(replyWait);
		} else if (hasReplyStarted) {
			hasReplyStarted = false;
			untrack(() => void speakReply());
		}
	});

	// a reply offered no tools is read while it streams, when it comes fast enough; one offered
	// tools may end in a tool call, so it waits for the end
	$effect(() => {
		if (!isOn || !isAwaitingReply || !isLoading() || !readsReplies()) return;

		const conversationId = conversationsStore.activeConversation?.id;

		if (!conversationId || agenticStore.isRunning(conversationId)) return;

		const id = replyRootId(conversationsStore.activeMessages);
		const last = conversationsStore.activeMessages.at(-1);

		if (!id || id === previousReplyId || last?.role !== MessageRole.ASSISTANT || !last.content)
			return;

		const content = last.content;

		untrack(() => {
			if (speechStore.wasStopped(id)) return;

			streamed ??= new StreamedSpeech(startFeed);
			streamed.update(content);

			if (streamed.isEarly && readingId !== id) beginReading(id);
		});
	});

	// the stop action under the reply, an interruption or another reply played ended the reading
	$effect(() => {
		if (!readingId || speechStore.readingId === readingId) return;

		untrack(() => {
			readingId = null;
			streamed = null;
		});
	});

	// nothing records and the last turn is sent: listen again
	$effect(() => {
		if (!isOn || isMuted || isSending || voice.state !== ChatFormVoiceState.IDLE) return;

		untrack(() => void listen());
	});

	// muted: the turn under way is dropped and the microphone closes, until it is unmuted
	$effect(() => {
		if (!isMuted || !voice.isVoiceModeTurn) return;

		if (voice.state === ChatFormVoiceState.STARTING || voice.state === ChatFormVoiceState.RECORDING)
			untrack(() => voice.cancel());
	});

	$effect(() => {
		if (!isOn) untrack(stop);
	});

	// another conversation opens: a reply in the one left is not waited for or read, and what was said goes nowhere
	let openConversationId = conversationsStore.activeConversation?.id ?? null;

	$effect(() => {
		const id = conversationsStore.activeConversation?.id ?? null;

		untrack(() => {
			// a new chat that gets its id with the first message stays the same conversation
			if (openConversationId && id !== openConversationId && isOn) dropTurn();

			openConversationId = id;
		});
	});

	onDestroy(() => {
		clearTimeout(replyWait);
		stopReading();
	});

	return {
		/** Whether voice mode can talk with a model here. */
		get available() {
			return available;
		},
		end,
		enter,
		/** A voice message records, to be sent at the next pause. */
		get isListening() {
			return isListening;
		},
		/** The microphone is muted: voice mode goes on, but nothing is heard. */
		get isMuted() {
			return isMuted;
		},
		/** Voice mode is on, listening or waiting for a reply. */
		get isOn() {
			return isOn;
		},
		/** Voice mode is on and its microphone warmed up: it shows as listening. */
		get isReady() {
			return isOn && isReady;
		},
		/** What the input box says in voice mode, null outside it. */
		get placeholder() {
			if (isMuted) return VOICE_MODE_TEXT.MUTED;

			return isListening ? VOICE_MODE_TEXT.LISTENING : null;
		},
		/**
		 * The recording row: a recording's, or once voice mode listened, recording all along, as a turn is sent and the
		 * microphone opens again out of sight; a restart that takes long shows. Muted, it stays, at rest.
		 */
		get row() {
			const mode = voiceStore.voiceModeResolution.mode;

			if (isMuted) return { mode, muted: true, shown: true, state: ChatFormVoiceState.RECORDING };

			if (!isOn || !isReady)
				return { mode: voice.mode, muted: false, shown: voice.isActive, state: voice.state };

			if (!isRestartSlow)
				return { mode, muted: false, shown: true, state: ChatFormVoiceState.RECORDING };

			const state =
				voice.state === ChatFormVoiceState.IDLE ? ChatFormVoiceState.TRANSCRIBING : voice.state;

			return { mode, muted: false, shown: true, state };
		},
		/** Sends what is said so far without waiting for the pause, as Enter does. */
		sendNow: sendTurn,
		toggleMute
	};
}
