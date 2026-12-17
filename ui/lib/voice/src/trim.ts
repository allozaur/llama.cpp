import { VOICE_TRIM } from './constants.js';
import { rms, rmsToDb } from './levels.js';
import { msToSamples, pcm16ToFloat } from './pcm.js';
import { isSpeechLevel } from './speech-detector.js';

/**
 * The part of a recording from its first speech to its last, with VOICE_TRIM.MARGIN_MS of quiet
 * on each side; see VOICE_TRIM for what is speech. All of it when no speech is found.
 */
export function trimSilence(samples: Int16Array, sampleRate: number): Int16Array {
	const frame = Math.max(1, msToSamples(sampleRate, VOICE_TRIM.FRAME_MS));
	const count = Math.floor(samples.length / frame);

	if (count === 0) return samples;

	const levels: number[] = [];

	for (let index = 0; index < count; index++) {
		levels.push(rmsToDb(rms(pcm16ToFloat(samples.subarray(index * frame, (index + 1) * frame)))));
	}

	const sorted = [...levels].sort((a, b) => a - b);
	const floorDb = sorted[Math.floor(count * VOICE_TRIM.FLOOR_PERCENTILE)];
	const leastSpeechDb = sorted[Math.floor(count * VOICE_TRIM.PEAK_PERCENTILE)] - VOICE_TRIM.BELOW_PEAK_DB;
	const isSpeech = (db: number) => db > leastSpeechDb && isSpeechLevel(db, floorDb);
	const first = levels.findIndex(isSpeech);

	if (first < 0) return samples;

	let last = count - 1;

	while (!isSpeech(levels[last])) last--;

	const margin = msToSamples(sampleRate, VOICE_TRIM.MARGIN_MS);

	return samples.slice(Math.max(0, first * frame - margin), Math.min(samples.length, (last + 1) * frame + margin));
}
