/**
 * voiceStore - Which model does what in voice input
 *
 * One place for what the microphone does with the conversation's model (dictation, or
 * nothing, see resolveVoiceMode), whether voice mode can send it voice messages, and for
 * the model that transcribes
 * dictation, so the chat form, the model picker and the Models manager agree on it: where
 * models are listed, a badge says what kind of hearing model each is (roleOf) and a
 * microphone which one transcribes dictation (isDictationModel), and picks it.
 */

import {
	SETTINGS_KEYS,
	VOICE_DICTATION_MODEL_LABEL,
	VOICE_TRANSCRIPTION_MODEL_AUTO
} from '#lib/constants/index.ts';
import { VoiceInputMode, VoiceMode, VoiceModelRole } from '#lib/enums/index.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';
import { modelsStore } from '#lib/stores/models/index.svelte.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import { dictationModelFor, resolveVoiceMode, voiceModelRole } from '#lib/utils/voice-mode.ts';

class VoiceStore {
	/** A router with a model that hears: the microphone stays, so it can say where to pick one. */
	readonly anyAudioModel = $derived.by(() => {
		void modelsStore.props.cacheVersion;

		return (
			serverStore.isRouterMode && modelsStore.models.some((option) => this.hasAudio(option.model))
		);
	});
	private readonly config = $derived(settingsStore.config);

	private readonly transcriptionSetting = $derived(
		String(this.config[SETTINGS_KEYS.VOICE_TRANSCRIPTION_MODEL] ?? VOICE_TRANSCRIPTION_MODEL_AUTO)
	);

	/** The dictation model is picked automatically, not chosen in Settings > Voice. */
	readonly dictationIsAutomatic = $derived(
		this.transcriptionSetting.trim() === VOICE_TRANSCRIPTION_MODEL_AUTO
	);

	/** Router mode: what Automatic transcribes with when the chat model can't hear, a loaded model with audio input. */
	readonly loadedAudioModel = $derived.by(() => {
		void modelsStore.props.cacheVersion;

		if (!serverStore.isRouterMode) return null;

		return (
			modelsStore.models.find(
				(option) => this.hasAudio(option.model) && modelsStore.isModelLoaded(option.model)
			)?.model ?? null
		);
	});

	/** The model that transcribes dictation for chat models that can't hear, null when none can. */
	readonly dictationModel = $derived.by(() => {
		const singleModel = serverStore.isRouterMode ? null : modelsStore.activeModelId;

		return dictationModelFor({
			isRouter: serverStore.isRouterMode,
			loadedAudioModel: this.loadedAudioModel,
			singleModel,
			singleModelHasAudio: this.hasAudio(singleModel),
			transcriptionModel: this.transcriptionSetting,
			transcriptionModelHasAudio: this.hasAudio(this.transcriptionSetting || null)
		});
	});

	/** Router mode: a model with audio input for voice mode, loaded or not; a loaded one first. */
	readonly listedAudioModel = $derived.by(() => {
		void modelsStore.props.cacheVersion;

		if (!serverStore.isRouterMode) return null;

		return (
			this.loadedAudioModel ??
			modelsStore.models.find((option) => this.hasAudio(option.model))?.model ??
			null
		);
	});
	/** What the microphone does for the conversation's model: it always dictates. */
	readonly resolution = $derived.by(() =>
		this.resolve(VoiceInputMode.DICTATION, this.loadedAudioModel)
	);

	/**
	 * What voice mode records for the conversation's model: voice messages, when it hears. Else it
	 * dictates with a model that hears, which turning voice mode on loads when it is not loaded.
	 */
	readonly voiceModeResolution = $derived.by(() =>
		this.resolve(VoiceInputMode.AUTO, this.listedAudioModel)
	);

	/** The model that transcribes voice mode, null when voice mode is unavailable. */
	readonly voiceModeModel = $derived(
		this.voiceModeResolution.mode === VoiceMode.UNAVAILABLE
			? null
			: this.voiceModeResolution.transcriptionModel
	);

	/**
	 * The model that says replies aloud: the conversation's model when it can speak, else the one
	 * that transcribes voice mode for it when that one can. Null when none can.
	 */
	readonly speechModel = $derived.by(() => {
		const chatModel = modelsStore.activeModelId;
		const transcriptionModel = this.voiceModeModel;

		if (chatModel && modelsStore.modelSpeaks(chatModel)) return chatModel;

		return transcriptionModel && modelsStore.modelSpeaks(transcriptionModel)
			? transcriptionModel
			: null;
	});

	/**
	 * A model that could take dictation while none does: a speech-to-text model first, else a
	 * chat model that hears. Null when the microphone already works or no model can hear.
	 */
	readonly suggestedDictationModel = $derived.by(() => {
		void modelsStore.props.cacheVersion;

		if (!serverStore.isRouterMode || this.dictationModel) return null;

		const hearing = modelsStore.models.filter((option) => this.hasAudio(option.model));

		return (
			(
				hearing.find((option) => this.roleOf(option.model) === VoiceModelRole.TRANSCRIPTION) ??
				hearing[0]
			)?.model ?? null
		);
	});

	/**
	 * Voice mode can talk with the conversation's model: in voice messages when it hears, else
	 * in text that a model that hears transcribes.
	 */
	readonly voiceModeAvailable = $derived(this.voiceModeResolution.mode !== VoiceMode.UNAVAILABLE);

	/** Voice mode's microphone is muted: it goes on, replies included, but nothing is heard. */
	voiceModeMuted = $state(false);

	/** Voice mode is on: one switch for the whole app, kept as other conversations open. */
	voiceModeOn = $state(false);

	/** The conversation's own model cannot hear, so another model has to transcribe for it. */
	get dictationIsNeeded(): boolean {
		return !this.hasAudio(modelsStore.activeModelId);
	}

	constructor() {
		// the open conversation is deleted: voice mode ends with it
		conversationsStore.onConversationsDeleted((ids) => {
			const openId = conversationsStore.activeConversation?.id;

			if (openId && ids.includes(openId)) this.endVoiceMode();
		});
	}

	/**
	 * What a menu offers for a model's part in dictation: to link it, keep the one Automatic
	 * picked, or unlink the one this conversation chose. A menu item is too short to say what
	 * unlinking frees, and the row's microphone says no more than the menu does - the confirmation
	 * that opens first is where the memory it gives back is named.
	 */
	dictationMenuLabel(model: string): string {
		if (!this.isDictationModel(model)) return VOICE_DICTATION_MODEL_LABEL.use;

		return this.dictationIsAutomatic
			? VOICE_DICTATION_MODEL_LABEL.keep
			: VOICE_DICTATION_MODEL_LABEL.unlink;
	}

	/** Turns voice mode off; it starts unmuted next time. */
	endVoiceMode(): void {
		this.voiceModeOn = false;
		this.voiceModeMuted = false;
	}

	/** Turns voice mode on and loads the model that transcribes for it, so it is ready by the first pause. */
	enterVoiceMode(): void {
		this.voiceModeOn = true;

		const model = this.voiceModeModel;

		if (model && !modelsStore.isModelLoaded(model)) {
			void modelsStore.status
				.load(model)
				.catch((error) => console.error('Unable to load the voice mode model:', error));
		}
	}

	/** Whether a model has audio input, as far as its props say. */
	hasAudio(model: string | null): boolean {
		void modelsStore.props.cacheVersion;

		return model ? modelsStore.props.modelSupportsAudio(model) : false;
	}

	/** Whether a model is the one that transcribes dictation for chat models that can't hear. */
	isDictationModel(model: string): boolean {
		return this.dictationModel === model;
	}

	/**
	 * Links a model to the conversation's dictation, as a press on its microphone does. A
	 * conversation whose model cannot hear has no use for a link to a model that is not loaded,
	 * so the link loads it too.
	 */
	linkDictation(model: string): void {
		this.useForDictation(model);

		if (this.dictationIsNeeded && !modelsStore.isModelLoaded(model)) {
			void modelsStore.status
				.load(model)
				.catch((error) => console.error('Unable to load the dictation model:', error));
		}
	}

	/** What kind of model with audio input a model is, null when it cannot hear. */
	roleOf(model: string): VoiceModelRole | null {
		return voiceModelRole(model, this.hasAudio(model));
	}

	/**
	 * Unlinks a model from the conversation's dictation, handing the choice back to Automatic, and
	 * unloads it when the conversation was the reason it was loaded. The caller asks first.
	 */
	unlinkDictation(model: string): void {
		this.useForDictation(VOICE_TRANSCRIPTION_MODEL_AUTO);

		if (this.wouldUnloadOnUnlink(model)) {
			void modelsStore.status
				.unload(model)
				.catch((error) => console.error('Unable to unload the dictation model:', error));
		}
	}

	/** Makes a model the one that transcribes dictation (Settings > Voice > Transcription model). */
	useForDictation(model: string): void {
		settingsStore.updateConfig(SETTINGS_KEYS.VOICE_TRANSCRIPTION_MODEL, model);
	}

	/**
	 * Whether unlinking a model from dictation would free its memory: the conversation needed a
	 * model that hears, so this one was loaded for no other reason. What a press on the
	 * microphone asks about before it unlinks.
	 */
	wouldUnloadOnUnlink(model: string): boolean {
		return this.dictationIsNeeded && modelsStore.isModelLoaded(model);
	}

	private resolve(setting: VoiceInputMode, audioModel: string | null) {
		const chatModel = modelsStore.activeModelId;

		return resolveVoiceMode({
			chatModel,
			chatModelHasAudio: this.hasAudio(chatModel),
			isRouter: serverStore.isRouterMode,
			loadedAudioModel: audioModel,
			setting,
			transcriptionModel: this.transcriptionSetting,
			transcriptionModelHasAudio: this.hasAudio(this.transcriptionSetting || null)
		});
	}
}

export const voiceStore = new VoiceStore();
