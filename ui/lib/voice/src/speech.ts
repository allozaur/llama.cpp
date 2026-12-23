import {
	MS_PER_SECOND,
	VOICE_API_PATHS,
	VOICE_AUDIO_CONTEXT_STATE,
	VOICE_CONTENT_TYPE_HEADER,
	VOICE_ERROR_MESSAGE,
	VOICE_JSON_MIME,
	VOICE_POST_METHOD,
	VOICE_SAMPLE_RATE,
	VOICE_SILENCE_DB,
	VOICE_SPEECH_ANALYSER_SIZE,
	VOICE_SPEECH_FORMAT,
	VOICE_SPEECH_MARKDOWN,
	VOICE_SPEECH_PIECE_MAX_CHARS,
	VOICE_SPEECH_RATE,
	VOICE_SPEECH_SENTENCE_END_PATTERN,
	VOICE_SPEECH_STREAM_MIN_CHARS_PER_S,
	VOICE_SPEECH_UNLOCK_SAMPLES,
	VOICE_TRAILING_SPACE_PATTERN,
	VOICE_WHITESPACE_RUN_PATTERN
} from './constants.js';
import { rms, rmsToDb } from './levels.js';
import type { SynthesizeSpeechOptions, VoiceServerContext } from './types.js';
import { encodeWav } from './wav.js';

/**
 * Speaks a text with `POST /v1/audio/speech`, for a model that can generate audio.
 * @returns the speech as a WAV blob
 * @throws Error when the server cannot speak it
 */
export async function synthesizeSpeech(
	context: VoiceServerContext,
	text: string,
	options: SynthesizeSpeechOptions = {}
): Promise<Blob> {
	const headers = new Headers(context.getHeaders?.());

	headers.set(VOICE_CONTENT_TYPE_HEADER, VOICE_JSON_MIME);

	const response = await (context.fetch ?? fetch)(context.resolveUrl(VOICE_API_PATHS.SPEECH), {
		body: JSON.stringify({
			input: text,
			response_format: VOICE_SPEECH_FORMAT,
			...(options.model ? { model: options.model } : {})
		}),
		headers,
		method: VOICE_POST_METHOD,
		signal: options.signal
	});

	if (!response.ok) throw new Error(`${VOICE_ERROR_MESSAGE.speechFailed} (${response.status})`);

	return response.blob();
}

/** What of a Markdown reply is said aloud: its words, without code, links' targets or markup. */
export function speakableText(markdown: string): string {
	let text = markdown;

	for (const [pattern, replacement] of VOICE_SPEECH_MARKDOWN) text = text.replace(pattern, replacement);

	return text.replace(VOICE_WHITESPACE_RUN_PATTERN, ' ').trim();
}

/** The sentences of a text, in order; one longer than VOICE_SPEECH_PIECE_MAX_CHARS is cut between words. */
export function speechSentences(text: string): string[] {
	return text
		.split(VOICE_SPEECH_SENTENCE_END_PATTERN)
		.flatMap((sentence) => cutLong(sentence.trim()))
		.filter(Boolean);
}

function cutLong(sentence: string): string[] {
	const pieces: string[] = [];
	let rest = sentence;

	while (rest.length > VOICE_SPEECH_PIECE_MAX_CHARS) {
		const space = rest.lastIndexOf(' ', VOICE_SPEECH_PIECE_MAX_CHARS);
		const end = space > 0 ? space : VOICE_SPEECH_PIECE_MAX_CHARS;

		pieces.push(rest.slice(0, end).trim());
		rest = rest.slice(end).trim();
	}

	return rest ? [...pieces, rest] : pieces;
}

/** Sentences given to a SpeechPlayer one by one, see SpeechPlayer.start. */
export interface SpeechFeed {
	/** Queues sentences to speak after the ones before. */
	add(sentences: readonly string[]): void;
	/** No more sentences come: the feed finishes once the queued ones are spoken. */
	end(): void;
	/** Settles once all is spoken, the playing is stopped, or a piece fails (the rest is dropped). */
	readonly finished: Promise<void>;
}

/**
 * Plays a reply aloud, piece by piece: the first sentence alone, so the voice starts soon, then
 * the queued sentences together up to VOICE_SPEECH_PIECE_MAX_CHARS. The next piece is spoken by
 * the server while the one before plays. It plays faster than the model speaks (VOICE_SPEECH_RATE),
 * keeping the voice's pitch, through one audio element that a press unlocks (unlock), so a reply
 * that arrives later may play without one.
 */
export class SpeechPlayer {
	private analyser: AnalyserNode | null = null;
	private audio: HTMLAudioElement | null = null;
	private context: AudioContext | null = null;
	private controller: AbortController | null = null;
	private output: Float32Array<ArrayBuffer> | null = null;

	/** The level of what plays now, in dBFS, to tell its echo from the speaker (EchoGate). */
	get outputDb(): number {
		if (!this.analyser || !this.output || this.audio?.paused !== false) return VOICE_SILENCE_DB;

		this.analyser.getFloatTimeDomainData(this.output);

		return rmsToDb(rms(this.output));
	}

	/** Speaks a Markdown reply, each piece by `synthesize`; resolves as SpeechFeed.finished does. */
	speak(markdown: string, synthesize: (piece: string, signal: AbortSignal) => Promise<Blob>): Promise<void> {
		return new StreamedSpeech(() => this.start(synthesize)).finish(markdown);
	}

	/**
	 * Starts speaking sentences as they are added, each piece by `synthesize`, for a reply that
	 * is still being written. Stops the reply played before.
	 */
	start(synthesize: (piece: string, signal: AbortSignal) => Promise<Blob>): SpeechFeed {
		this.stop();

		const controller = new AbortController();
		const { signal } = controller;
		const queued: string[] = [];
		let ended = false;
		let isFirst = true;
		let wake: (() => void) | null = null;
		const notify = () => {
			wake?.();
			wake = null;
		};
		// the next piece, once there is one: the first sentence alone, then as many as fit
		const nextPiece = async (): Promise<string | null> => {
			while (queued.length === 0 && !ended && !signal.aborted) {
				await new Promise<void>((resolve) => (wake = resolve));
			}

			if (signal.aborted || queued.length === 0) return null;

			let piece = queued.shift()!;

			while (!isFirst && queued.length > 0 && piece.length + 1 + queued[0].length <= VOICE_SPEECH_PIECE_MAX_CHARS) {
				piece = `${piece} ${queued.shift()!}`;
			}

			isFirst = false;

			return piece;
		};
		const fetchNext = () =>
			nextPiece().then((piece) => {
				if (signal.aborted || piece === null) return null;

				const blob = synthesize(piece, signal);

				// a piece fetched ahead may fail after the playing stopped
				blob.catch(() => {});

				return { blob };
			});
		const run = async () => {
			try {
				let next = await fetchNext();

				while (next && !signal.aborted) {
					const blob = await next.blob;

					if (signal.aborted) break;

					const following = fetchNext();

					await this.play(blob, signal);
					next = await following;
				}
			} catch (error) {
				if (!signal.aborted) {
					controller.abort();
					console.warn('Speaking the reply failed:', error);
				}
			} finally {
				if (this.controller === controller) this.controller = null;
			}
		};

		signal.addEventListener('abort', notify, { once: true });
		this.controller = controller;

		return {
			add(sentences) {
				queued.push(...sentences);
				notify();
			},
			end() {
				ended = true;
				notify();
			},
			finished: run()
		};
	}

	/** Stops the reply being played, if any. */
	stop(): void {
		this.controller?.abort();
		this.controller = null;
	}

	/**
	 * Readies the audio element; call it in a press. WebKit lets an element play sound without a
	 * press only once it played in one, so it plays a moment of silence now.
	 */
	unlock(): void {
		if (this.audio) {
			if (this.context?.state === VOICE_AUDIO_CONTEXT_STATE.SUSPENDED) void this.context.resume().catch(() => {});

			return;
		}

		const audio = new Audio();
		const silence = URL.createObjectURL(
			encodeWav(new Int16Array(VOICE_SPEECH_UNLOCK_SAMPLES), VOICE_SAMPLE_RATE)
		);

		this.audio = audio;
		this.measure(audio);
		audio.src = silence;
		void audio
			.play()
			.catch(() => {})
			.finally(() => URL.revokeObjectURL(silence));
	}

	// what plays goes through an analyser on its way out, so its level can be read
	private measure(audio: HTMLAudioElement): void {
		try {
			const context = new AudioContext();
			const analyser = context.createAnalyser();

			analyser.fftSize = VOICE_SPEECH_ANALYSER_SIZE;
			context.createMediaElementSource(audio).connect(analyser).connect(context.destination);
			this.context = context;
			this.analyser = analyser;
			this.output = new Float32Array(analyser.fftSize);
		} catch {
			// it plays without a level
		}
	}

	private play(blob: Blob, signal: AbortSignal): Promise<void> {
		this.unlock();

		const audio = this.audio!;
		const url = URL.createObjectURL(blob);

		return new Promise<void>((resolve) => {
			const done = () => {
				audio.removeEventListener('ended', done);
				audio.removeEventListener('error', done);
				signal.removeEventListener('abort', abort);
				URL.revokeObjectURL(url);
				resolve();
			};
			const abort = () => {
				audio.pause();
				done();
			};

			audio.addEventListener('ended', done);
			audio.addEventListener('error', done);
			signal.addEventListener('abort', abort, { once: true });
			// a new source resets the rate to the default one
			audio.defaultPlaybackRate = VOICE_SPEECH_RATE;
			audio.src = url;
			audio.playbackRate = VOICE_SPEECH_RATE;
			audio.play().catch(done);
		});
	}
}

/**
 * Speaks a reply while it is being written, once it comes faster than `minCharsPerS`: slower, it
 * would leave gaps between sentences, so it waits for the end. Only finished sentences are said
 * early, the last one on finish. The feed starts (`start`, e.g. SpeechPlayer.start) only once
 * there is something to say, so a player busy with something else is left alone until then.
 */
export class StreamedSpeech {
	private feed: SpeechFeed | null = null;
	private firstAt: number | null = null;
	private queued = 0;
	private checkedLength = 0;

	constructor(
		private readonly start: () => SpeechFeed,
		private readonly minCharsPerS = VOICE_SPEECH_STREAM_MIN_CHARS_PER_S,
		private readonly now: () => number = () => performance.now()
	) {}

	/** Whether the reply started to be said before it was finished. */
	get isEarly(): boolean {
		return this.feed !== null;
	}

	/** Takes the reply as written so far, in Markdown. */
	update(markdown: string): void {
		if (!markdown || VOICE_TRAILING_SPACE_PATTERN.test(markdown)) return;

		const now = this.now();

		this.firstAt ??= now;

		// A new sentence boundary can straddle two chunks.
		const tail = markdown.slice(Math.max(0, this.checkedLength - 1));

		this.checkedLength = markdown.length;

		if (!VOICE_SPEECH_SENTENCE_END_PATTERN.test(tail)) return;

		const sentences = speechSentences(speakableText(markdown));
		const finished = sentences.slice(0, -1);

		if (finished.length <= this.queued) return;

		if (!this.feed) {
			const seconds = (now - this.firstAt) / MS_PER_SECOND;

			if (seconds > 0 && markdown.length / seconds < this.minCharsPerS) return;
		}

		this.add(finished);
	}

	/** Takes the finished reply: the rest of it is said, all of it when it came too slowly. */
	finish(markdown: string): Promise<void> {
		const feed = this.add(speechSentences(speakableText(markdown)));

		feed.end();

		return feed.finished;
	}

	private add(sentences: string[]): SpeechFeed {
		const feed = (this.feed ??= this.start());

		feed.add(sentences.slice(this.queued));
		this.queued = Math.max(this.queued, sentences.length);

		return feed;
	}
}
