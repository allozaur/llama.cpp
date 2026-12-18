// Guards reading a reply aloud: only its words are said, in sentences of a size the server speaks
// well; while it streams, only finished sentences are read early, only when the reply comes fast
// enough, and the player is not taken before there is something to read.

import { speakableText, speechSentences, StreamedSpeech, type SpeechFeed } from '../src/speech.js';
import { VOICE_SPEECH_PIECE_MAX_CHARS } from '../src/constants.js';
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
		const speech = new StreamedSpeech(start, 40, () => now);

		speech.update('Hello');
		expect(start).not.toHaveBeenCalled();

		now = 100;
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
		const speech = new StreamedSpeech(start, 40, () => now);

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
