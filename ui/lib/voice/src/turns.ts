import { VOICE_TURNS } from './constants.js';
import { EchoGate } from './echo.js';
import { VoiceTurnEvent } from './enums.js';
import { levelToDb } from './levels.js';
import { PauseDetector } from './pauses.js';

export interface VoiceTurnsOptions {
	/** Time between two levels, as the capture sends them */
	intervalMs: number;
	/** Silence after speech that ends the speaker's turn */
	pauseMs: number;
	/** Speech needed before a pause ends the turn; a shorter sound is let go (PauseDetector) */
	minSpeechMs?: number;
}

/** What the page plays at the time of a level: a reply said aloud, which the microphone hears too. */
export interface VoiceTurnsOutput {
	playing: boolean;
	/** Its level in dBFS, see SpeechPlayer.outputDb */
	db: number;
}

/**
 * Turn-taking in a spoken talk, from the microphone's levels: the speaker's turn ends at a pause, and
 * speech over what the page plays interrupts it. What plays, and its echo for a moment after, is never
 * taken for the speaker (EchoGate).
 */
export class VoiceTurns {
	private readonly echo = new EchoGate();
	private readonly intervalMs: number;
	private readonly pauses: PauseDetector;
	private echoLeftMs = 0;
	private overOutputMs = 0;
	private wasPlaying = false;

	constructor(options: VoiceTurnsOptions) {
		this.intervalMs = options.intervalMs;
		this.pauses = new PauseDetector({
			intervalMs: options.intervalMs,
			maxSegmentMs: Infinity,
			minSpeechMs: options.minSpeechMs,
			pauseMs: options.pauseMs
		});
	}

	/** Whether the microphone may hear what plays or its echo: speech then is not the speaker's turn. */
	get isEchoing(): boolean {
		return this.echoLeftMs > 0;
	}

	/** Takes the newest level (0..1) and what plays meanwhile; says when the turn ends or is interrupted. */
	push(level: number, output: VoiceTurnsOutput): VoiceTurnEvent | null {
		const ms = this.intervalMs;
		const wasEchoing = this.isEchoing;

		// each sound is played at its own volume: the room passes it on anew
		if (output.playing && !this.wasPlaying) this.echo.relearn();

		this.wasPlaying = output.playing;
		this.echoLeftMs = output.playing ? VOICE_TURNS.ECHO_TAIL_MS : Math.max(0, this.echoLeftMs - ms);

		const isPause = this.pauses.push(level);
		const isSpeech = this.echo.push(levelToDb(level), output.db, ms);

		if (!wasEchoing && !this.isEchoing) return isPause ? VoiceTurnEvent.END : null;

		// a short dip between words does not start the count over
		this.overOutputMs = isSpeech ? this.overOutputMs + ms : Math.max(0, this.overOutputMs - ms);

		if (this.overOutputMs >= VOICE_TURNS.INTERRUPT_MS) {
			this.overOutputMs = 0;
			this.echoLeftMs = 0;

			return VoiceTurnEvent.INTERRUPT;
		}

		// the echo died away, nobody spoke over it: what was heard is no turn
		if (!this.isEchoing) {
			this.overOutputMs = 0;
			this.pauses.reset();
		}

		return null;
	}

	/** Starts a new turn, e.g. for a new recording. */
	reset(): void {
		this.pauses.reset();
		this.overOutputMs = 0;
		this.wasPlaying = false;
	}
}
