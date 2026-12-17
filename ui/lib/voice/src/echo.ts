import { VOICE_ECHO } from './constants.js';
import { SpeechDetector } from './speech-detector.js';

/**
 * Tells the speaker's voice from the echo of what the page plays (a reply said aloud), in the
 * microphone's levels. The echo is what plays, a moment later and quieter by how much the room
 * passes on (the coupling): the gate learns the coupling from the first loud moments it hears,
 * and then takes for speech only what is VOICE_ECHO.MARGIN_DB louder than the echo can be, and
 * clearly above the room's noise.
 */
export class EchoGate {
	private couplingDb: number | null = null;
	private learnedMs = 0;
	private readonly played: number[] = [];
	private readonly room = new SpeechDetector({ speechDb: VOICE_ECHO.SPEECH_ABOVE_FLOOR_DB });

	/** Learns the coupling again from the next loud moments, e.g. for a new sound played at its own volume. */
	relearn(): void {
		this.couplingDb = null;
		this.learnedMs = 0;
	}

	/**
	 * Takes the microphone's level and the level of what plays, both in dBFS, for the newest
	 * `ms`, and returns whether the microphone hears the speaker.
	 */
	push(micDb: number, outputDb: number, ms: number): boolean {
		const isRoomSpeech = this.room.push(micDb, ms);

		this.played.push(outputDb);

		// the echo comes a moment after the sound, and rings on a moment
		while (this.played.length > Math.ceil(VOICE_ECHO.DELAY_MS / ms) + 1) this.played.shift();

		const playedDb = Math.max(...this.played);
		const excessDb = micDb - playedDb;

		if (playedDb > VOICE_ECHO.LOUD_OUTPUT_DB && this.learnedMs < VOICE_ECHO.LEARN_MS) {
			this.learnedMs += ms;
			this.couplingDb = Math.max(this.couplingDb ?? excessDb, excessDb);

			return false;
		}

		if (playedDb <= VOICE_ECHO.SILENT_OUTPUT_DB || this.couplingDb === null) return isRoomSpeech;

		if (excessDb > this.couplingDb + VOICE_ECHO.MARGIN_DB) return isRoomSpeech;

		// louder echo than learned, but not by the margin: the room passes on more than thought
		if (playedDb > VOICE_ECHO.LOUD_OUTPUT_DB && excessDb > this.couplingDb) {
			this.couplingDb += (excessDb - this.couplingDb) * VOICE_ECHO.FOLLOW;
		}

		return false;
	}
}
