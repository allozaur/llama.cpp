// Guards turn-taking in voice mode: the turn ends at a pause, what plays and its echo are no turn,
// and speech over what plays interrupts it.

import { VOICE_SILENCE_DB, VOICE_TURNS } from '../src/constants.js';
import { EchoGate } from '../src/echo.js';
import { VoiceTurnEvent } from '../src/enums.js';
import { levelToDb } from '../src/levels.js';
import { VoiceTurns, type VoiceTurnsOutput } from '../src/turns.js';
import { describe, expect, it } from 'vitest';

const INTERVAL = 50;
const QUIET = 0.1;
const SPEECH = 0.6;
const ECHO = 0.5;
const OVER_ECHO = 0.9;
const SILENT: VoiceTurnsOutput = { db: VOICE_SILENCE_DB, playing: false };
const PLAYING: VoiceTurnsOutput = { db: -20, playing: true };

/** Pushes `ms` worth of one level; the events it gave. */
function hold(turns: VoiceTurns, level: number, ms: number, output = SILENT): VoiceTurnEvent[] {
	const events: VoiceTurnEvent[] = [];

	for (let t = 0; t < ms; t += INTERVAL) {
		const event = turns.push(level, output);

		if (event) events.push(event);
	}

	return events;
}

function newTurns() {
	return new VoiceTurns({ intervalMs: INTERVAL, pauseMs: 500 });
}

describe('VoiceTurns', () => {
	it('ends the turn at a pause after speech', () => {
		const turns = newTurns();

		expect(hold(turns, QUIET, 300)).toEqual([]);
		expect(hold(turns, SPEECH, 600)).toEqual([]);
		expect(hold(turns, QUIET, 1000)).toEqual([VoiceTurnEvent.END]);
	});

	it('takes neither what plays nor its echo for a turn', () => {
		const turns = newTurns();

		hold(turns, QUIET, 500);

		expect(hold(turns, ECHO, 1500, PLAYING)).toEqual([]);
		expect(turns.isEchoing).toBe(true);
		expect(hold(turns, QUIET, VOICE_TURNS.ECHO_TAIL_MS)).toEqual([]);
		expect(turns.isEchoing).toBe(false);
		expect(hold(turns, QUIET, 1000)).toEqual([]);

		// the speaker's own turn after it still ends at its pause
		expect(hold(turns, SPEECH, 600)).toEqual([]);
		expect(hold(turns, QUIET, 1000)).toEqual([VoiceTurnEvent.END]);
	});

	it('is interrupted by speech over what plays', () => {
		const turns = newTurns();

		hold(turns, QUIET, 500);
		hold(turns, ECHO, 1000, PLAYING);

		expect(hold(turns, OVER_ECHO, VOICE_TURNS.INTERRUPT_MS, PLAYING)).toEqual([
			VoiceTurnEvent.INTERRUPT
		]);
		expect(turns.isEchoing).toBe(false);
	});
});

describe('EchoGate', () => {
	/** Pushes `ms` worth of one microphone level against what plays; whether any was speech. */
	function push(gate: EchoGate, micDb: number, outputDb: number, ms: number): boolean {
		let speech = false;

		for (let t = 0; t < ms; t += INTERVAL) speech = gate.push(micDb, outputDb, INTERVAL) || speech;

		return speech;
	}

	it('learns a louder room again after relearn', () => {
		const quiet = levelToDb(QUIET);
		const learned = new EchoGate();
		const relearned = new EchoGate();

		for (const gate of [learned, relearned]) {
			push(gate, quiet, VOICE_SILENCE_DB, 500);
			push(gate, -30, -20, 1000);
		}

		relearned.relearn();
		push(relearned, -18, -20, 1000);

		expect(push(learned, -18, -20, 300)).toBe(true);
		expect(push(relearned, -18, -20, 300)).toBe(false);
	});
});
