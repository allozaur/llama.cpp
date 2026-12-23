// Guards trimming the silence around a voice mode clip: speech is kept with a margin of quiet,
// and a clip with no speech is kept whole.

import { VOICE_TRIM } from '../src/constants.js';
import { trimSilence } from '../src/trim.js';
import { describe, expect, it } from 'vitest';

const RATE = 16000;

/** Low noise, the same on every run. */
function noise(seconds: number, amplitude = 30): Int16Array {
	const samples = new Int16Array(Math.round(RATE * seconds));
	let seed = 1;

	for (let index = 0; index < samples.length; index++) {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		samples[index] = Math.round(((seed / 2147483648) * 2 - 1) * amplitude);
	}

	return samples;
}

function tone(seconds: number, amplitude = 8000): Int16Array {
	const samples = new Int16Array(Math.round(RATE * seconds));

	for (let index = 0; index < samples.length; index++) {
		samples[index] = Math.round(Math.sin((2 * Math.PI * 220 * index) / RATE) * amplitude);
	}

	return samples;
}

function concat(...parts: Int16Array[]): Int16Array {
	const out = new Int16Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;

	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}

	return out;
}

describe('trimSilence', () => {
	it('keeps the speech with a margin of quiet on each side', () => {
		const speech = tone(0.5);
		const trimmed = trimSilence(concat(noise(1), speech, noise(1)), RATE);
		const margin = (RATE * VOICE_TRIM.MARGIN_MS) / 1000;
		const frame = (RATE * VOICE_TRIM.FRAME_MS) / 1000;

		expect(Math.abs(trimmed.length - (speech.length + 2 * margin))).toBeLessThanOrEqual(2 * frame);
	});

	it('takes the room for quiet after a moment of digital silence', () => {
		const speech = tone(0.5);
		const trimmed = trimSilence(concat(new Int16Array(RATE / 2), noise(1), speech, noise(1)), RATE);
		const margin = (RATE * VOICE_TRIM.MARGIN_MS) / 1000;
		const frame = (RATE * VOICE_TRIM.FRAME_MS) / 1000;

		expect(Math.abs(trimmed.length - (speech.length + 2 * margin))).toBeLessThanOrEqual(2 * frame);
	});

	it('keeps a clip with no speech whole', () => {
		const clip = noise(1);

		expect(trimSilence(clip, RATE)).toBe(clip);
	});
});
