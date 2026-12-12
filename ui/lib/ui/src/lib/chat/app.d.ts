// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces

import { ModelModality, ServerModelStatus, ServerRole } from '#lib/chat/enums/index.ts';
// Import chat types from dedicated module
import type {
	// API types
	ApiChatCompletionRequest,
	ApiChatCompletionResponse,
	ApiChatCompletionStreamChunk,
	ApiChatCompletionToolCall,
	ApiChatCompletionToolCallDelta,
	ApiChatMessageContentPart,
	ApiChatMessageData,
	ApiContextSizeError,
	ApiErrorResponse,
	ApiLlamaCppServerProps,
	ApiModelDataEntry,
	ApiModelLoadStage,
	ApiModelsDownloadRequest,
	ApiModelsDownloadResponse,
	ApiModelsListResponse,
	ApiModelsLoadResponse,
	ApiModelsSseData,
	ApiModelsSseEvent,
	ApiModelsSseProgress,
	ApiModelsUnloadResponse,
	ApiProcessingState,
	ChatAttachmentDisplayItem,
	// Chat types
	ChatMessagePromptProgress,
	ChatMessageSiblingInfo,
	ChatMessageTimings,
	ChatMessageType,
	ChatRole,
	ChatUploadedFile,
	DatabaseMessage,
	DatabaseMessageExtra,
	DatabaseMessageExtraAudioFile,
	DatabaseMessageExtraImageFile,
	DatabaseMessageExtraLegacyContext,
	DatabaseMessageExtraPdfFile,
	DatabaseMessageExtraTextFile,
	DatabaseMessageExtraVideoFile,
	// Database types
	DatabaseSession,
	ExportedSession,
	ExportedSessions,
	ModelLoadProgress,
	// Model types
	ModelModalities,
	ModelOption,
	// Settings types
	SettingsChatServiceOptions,
	SettingsConfigType,
	SettingsConfigValue,
	SettingsFieldConfig
} from '#lib/chat/types/index.ts';

declare global {
	// namespace App {
	// interface Error {}
	// interface Locals {}
	// interface PageData {}
	// interface PageState {}
	// interface Platform {}
	// }

	export {
		// API types
		ApiChatCompletionRequest,
		ApiChatCompletionResponse,
		ApiChatCompletionStreamChunk,
		ApiChatCompletionToolCall,
		ApiChatCompletionToolCallDelta,
		ApiChatMessageData,
		ApiChatMessageContentPart,
		ApiContextSizeError,
		ApiErrorResponse,
		ApiLlamaCppServerProps,
		ApiModelDataEntry,
		ApiModelLoadStage,
		ModelDownloadProgress,
		ApiModelsSseProgress,
		ApiModelsSseData,
		ApiModelsSseDownloadProgressData,
		ApiModelsSseEvent,
		ApiModelsListResponse,
		ApiModelsLoadResponse,
		ApiModelsDownloadRequest,
		ApiModelsDownloadResponse,
		ApiModelsUnloadResponse,
		ApiProcessingState,
		// Chat types
		ChatAttachmentDisplayItem,
		ChatMessagePromptProgress,
		ChatMessageSiblingInfo,
		ChatMessageTimings,
		ChatMessageType,
		ChatRole,
		ChatUploadedFile,
		// Database types
		DatabaseSession,
		DatabaseMessage,
		DatabaseMessageExtra,
		DatabaseMessageExtraAudioFile,
		DatabaseMessageExtraVideoFile,
		DatabaseMessageExtraImageFile,
		DatabaseMessageExtraTextFile,
		DatabaseMessageExtraPdfFile,
		DatabaseMessageExtraLegacyContext,
		ExportedSession,
		ExportedSessions,
		// Enum types
		ModelModality,
		ServerRole,
		ServerModelStatus,
		// Model types
		ModelModalities,
		ModelOption,
		ModelLoadProgress,
		// Settings types
		SettingsChatServiceOptions,
		SettingsConfigValue,
		SettingsFieldConfig,
		SettingsConfigType
	};
}

declare global {
	interface Window {
		idxCodeBlock?: number;

		// Llama Code's macOS app: the Finder's folder picker, answering absolute paths ([] on cancel)
		llamaNative?: { pickFolders?: () => Promise<string[]> };

		// File System Access API - not in the DOM lib and unavailable in some browsers
		showDirectoryPicker?: (options?: {
			id?: string;
			mode?: 'read' | 'readwrite';
			startIn?: FileSystemHandle | string;
		}) => Promise<FileSystemDirectoryHandle>;
	}
}
