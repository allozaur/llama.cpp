import {
	resolveMicrophone,
	VOICE_MICROPHONE_AUTO,
	type VoiceCaptureOptions,
	type VoiceServerContext,
	type VoiceSessionOptions,
	VoiceTranscriptionError
} from '@ggml-org/llama-voice';
import {
	HEADERS,
	SETTINGS_KEYS,
	VOICE_MODE_MESSAGE,
	VOICE_NOT_SUPPORTED_STATUS,
	VOICE_RELATIVE_PATH_PATTERN
} from '#lib/constants/index.ts';
import type { SettingsConfigType } from '#lib/types/index.ts';
import { getAuthHeaders } from '#lib/utils/api-headers.ts';
import { serverUrl } from '#lib/utils/server-config.ts';

/** What a feature asks of the voice wiring, besides the settings. */
export interface VoiceSessionRequest {
	/** The model that transcribes, from resolveVoiceMode(); null leaves it to the server */
	model: string | null;
	/** Router mode: the model goes in the request, as the router routes on it */
	isRouter: boolean;
	/** False records without transcribing, e.g. a voice message when transcripts are off */
	transcribe?: boolean;
}

/**
 * The session options voice features share: where to capture from, and how to transcribe.
 * The capture is always plain options, so a feature can also open a VoiceCapture of its own
 * with them.
 */
export type VoiceSessionWiring = Pick<VoiceSessionOptions, 'realtime' | 'transcribe'> & {
	capture: VoiceCaptureOptions;
};

/**
 * **VoiceService** - How the voice engine (@ggml-org/llama-voice) reaches this app's server and settings
 *
 * The engine imports no app code: it is handed a VoiceServerContext and plain capture
 * options. This builds both from the active server and the Voice settings, once for every
 * feature that records (the chat form's dictation and voice messages, voice mode), so they
 * reach the server the same way and follow the same settings.
 */
export class VoiceService {
	/**
	 * Why a transcription failed, where the app can say more than the server did, else null.
	 * A model that only transcribes live (Voxtral Realtime) has no HTTP route, and the
	 * realtime socket is left out for a server with an API key (see serverContext), so
	 * there it cannot transcribe at all.
	 */
	static failureReason(error: unknown): string | null {
		const liveOnly =
			error instanceof VoiceTranscriptionError && error.status === VOICE_NOT_SUPPORTED_STATUS;

		return liveOnly && !VoiceService.serverContext().realtime
			? VOICE_MODE_MESSAGE.realtimeOnlyBehindKey
			: null;
	}

	/** The transcription language from the Voice settings, undefined to let the model tell. */
	static language(config: SettingsConfigType): string | undefined {
		return String(config[SETTINGS_KEYS.VOICE_TRANSCRIPTION_LANGUAGE] ?? '').trim() || undefined;
	}

	/**
	 * The server's routes and auth for the engine, and whether its realtime socket can be
	 * used: a browser websocket can not send the API key, so a server that needs one gets
	 * HTTP only.
	 */
	static serverContext(): { context: VoiceServerContext; realtime: boolean } {
		const hasAuth = Object.keys(getAuthHeaders()).some(
			(key) => key.toLowerCase() === HEADERS.AUTHORIZATION.toLowerCase()
		);

		return {
			context: {
				getHeaders: () => getAuthHeaders(),
				resolveUrl: (path) => serverUrl(path.replace(VOICE_RELATIVE_PATH_PATTERN, ''))
			},
			realtime: !hasAuth
		};
	}

	/**
	 * The capture, realtime and transcribe options of a voice session, from the Voice
	 * settings (microphone, boost, language) and the active server. Async:
	 * picking the microphone may list the devices.
	 */
	static async sessionOptions(
		config: SettingsConfigType,
		request: VoiceSessionRequest
	): Promise<VoiceSessionWiring> {
		const { context, realtime } = VoiceService.serverContext();
		const deviceId = await resolveMicrophone(
			String(config[SETTINGS_KEYS.VOICE_MICROPHONE] ?? VOICE_MICROPHONE_AUTO)
		);

		return {
			capture: {
				boost: config[SETTINGS_KEYS.VOICE_BOOST] !== false,
				...(deviceId ? { deviceId } : {})
			},
			realtime,
			transcribe:
				request.transcribe === false
					? undefined
					: {
							context,
							language: VoiceService.language(config),
							model: request.isRouter && request.model ? request.model : undefined
						}
		};
	}
}
