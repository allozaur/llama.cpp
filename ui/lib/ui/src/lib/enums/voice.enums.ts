/**
 * Where a recording is, as the recording bar shows it: waiting for the microphone, recording, waiting for its text, or
 * held while the microphone is muted.
 */
export enum VoiceRecordingBarStatus {
	MUTED = 'muted',
	RECORDING = 'recording',
	STARTING = 'starting',
	WAITING = 'waiting'
}

/** Where a voice clip's transcript is: none asked for, on its way, there, or failed. */
export enum VoiceTranscriptStatus {
	DONE = 'done',
	ERROR = 'error',
	IDLE = 'idle',
	TRANSCRIBING = 'transcribing'
}

/** `XS` under the text of a voice message, `SM` for a chip in the chat form, `MD` for a message bubble. */
export enum VoiceWaveformSize {
	MD = 'md',
	SM = 'sm',
	XS = 'xs'
}

/** Where a transcript stands by its clip: folded under it, or as the message's text with the clip under it. */
export enum VoiceTranscriptLayout {
	REVEAL = 'reveal',
	TEXT_FIRST = 'text-first'
}
