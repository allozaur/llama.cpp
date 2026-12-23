// Guards reading a reply aloud: only its words are said, in sentences of a size the server speaks
// well; while it streams, only finished sentences are read early, only when the reply comes fast
// enough, and the player is not taken before there is something to read.

import { speakableText, speechSentences, SpeechPlayer, StreamedSpeech, type SpeechFeed } from '../src/speech.js';
import { VOICE_SPEECH_PIECE_MAX_CHARS, VOICE_SPEECH_STREAM_MIN_CHARS_PER_S } from '../src/constants.js';
import { describe, expect, it, vi } from 'vitest';

function fakeFeed() {
	const added: (readonly string[])[] = [];
	const feed: SpeechFeed = {
		add: (sentences) => void added.push(sentences),
		end: vi.fn(),
		finished: Promise.resolve()
	};

	return { added, feed, start: vi.fn(() => feed) };
}

function sentences(markdown: string) {
	return speechSentences(speakableText(markdown));
}

describe('speakableText', () => {
	it('says only the words of a Markdown reply', () => {
		const markdown = [
			'# Title',
			'- **Bold** and `code` with a [link](https://example.com).',
			'![image](a.png)',
			'```js',
			'const left = open;'
		].join('\n');

		expect(speakableText(markdown)).toBe('Title Bold and code with a link.');
	});
});

describe('speechSentences', () => {
	it('cuts a sentence too long to say in one piece between words', () => {
		const long = Array.from({ length: VOICE_SPEECH_PIECE_MAX_CHARS }, () => 'word').join(' ');
		const pieces = speechSentences(`Short one. ${long}.`);

		expect(pieces[0]).toBe('Short one.');
		expect(pieces.length).toBeGreaterThan(2);
		expect(pieces.every((piece) => piece.length <= VOICE_SPEECH_PIECE_MAX_CHARS)).toBe(true);
		expect(pieces.slice(1).join(' ')).toBe(`${long}.`);
	});
});

describe('StreamedSpeech', () => {
	it('reads a fast reply early, a finished sentence at a time', async () => {
		const { added, feed, start } = fakeFeed();
		let now = 0;
		const speech = new StreamedSpeech(start, VOICE_SPEECH_STREAM_MIN_CHARS_PER_S, () => now);

		speech.update('Hello');
		expect(start).not.toHaveBeenCalled();

		now = 100;
		speech.update('Hello world.');
		speech.update('Hello world. ');
		expect(start).not.toHaveBeenCalled();
		speech.update('Hello world. And');
		expect(speech.isEarly).toBe(true);
		expect(added).toEqual([sentences('Hello world.')]);

		const reply = 'Hello world. And the rest.';

		await speech.finish(reply);
		expect(added.flat()).toEqual(sentences(reply));
		expect(feed.end).toHaveBeenCalled();
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('waits for the end of a slow reply, and takes the player only then', async () => {
		const { added, start } = fakeFeed();
		let now = 0;
		const speech = new StreamedSpeech(start, VOICE_SPEECH_STREAM_MIN_CHARS_PER_S, () => now);

		speech.update('Hi');
		now = 1000;
		speech.update('Hi there. More');

		expect(speech.isEarly).toBe(false);
		expect(start).not.toHaveBeenCalled();

		const reply = 'Hi there. More to come.';

		await speech.finish(reply);
		expect(added.flat()).toEqual(sentences(reply));
	});
});

describe('SpeechPlayer', () => {
	it('does not play a late response after stop', async () => {
		const player = new SpeechPlayer();
		const unlock = vi.spyOn(player, 'unlock').mockImplementation(() => {});
		let finish!: (blob: Blob) => void;
		const response = new Promise<Blob>((resolve) => (finish = resolve));
		const synthesize = vi.fn(() => response);
		const playback = player.speak('First. Second.', synthesize);

		await vi.waitFor(() => expect(synthesize).toHaveBeenCalledOnce());
		player.stop();
		finish(new Blob());
		await playback;
		expect(synthesize).toHaveBeenCalledOnce();
		expect(unlock).not.toHaveBeenCalled();
	});
});
