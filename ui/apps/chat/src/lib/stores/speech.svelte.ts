/**
 * speechStore - Replies said aloud
 *
 * One player for the whole app, so one reply is said at a time: the play action under a reply
 * and voice mode both play through it, and the reply being said shows a stop action, whichever
 * started it. The voice is voiceStore.speechModel's.
 */

import { SpeechPlayer, synthesizeSpeech } from '@ggml-org/llama-voice';
import { VoiceService } from '#lib/services/voice.service.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { voiceStore } from '#lib/stores/voice.svelte.ts';

class SpeechStore {
	readonly player = new SpeechPlayer();

	/** The reply being said (the id its actions are under), null when none is. */
	readingId = $state<string | null>(null);

	/** Says a piece of a reply with the speech model, for SpeechPlayer.speak and start. */
	synthesize = (piece: string, signal: AbortSignal): Promise<Blob> => {
		const { context } = VoiceService.serverContext();
		const model = serverStore.isRouterMode ? (voiceStore.speechModel ?? undefined) : undefined;

		return synthesizeSpeech(context, piece, { model, signal });
	};

	// the reply the user stopped last: voice mode does not start it again
	private stoppedId: string | null = null;

	/** Whether a model can say replies aloud. */
	get available(): boolean {
		return voiceStore.speechModel !== null;
	}

	/** The player says the reply `id`, started by voice mode: it shows as being read. */
	begin(id: string): void {
		this.readingId = id;
	}

	/** The reply `id` is said or stopped. */
	finish(id: string): void {
		if (this.readingId === id) this.readingId = null;
	}

	/** Stops what is being said, as the user asked; voice mode, if on, goes on listening. */
	stop(): void {
		this.stoppedId = this.readingId;
		this.player.stop();
		this.readingId = null;
	}

	/** Says a reply aloud, or stops it when it is the one being said. Call it in a press. */
	async toggleReading(id: string, markdown: string): Promise<void> {
		if (this.readingId === id) return this.stop();

		this.player.unlock();
		this.readingId = id;
		this.stoppedId = null;
		await this.player.speak(markdown, this.synthesize);
		this.finish(id);
	}

	/** Whether the user stopped the reply `id`. */
	wasStopped(id: string): boolean {
		return this.stoppedId === id;
	}
}

export const speechStore = new SpeechStore();
