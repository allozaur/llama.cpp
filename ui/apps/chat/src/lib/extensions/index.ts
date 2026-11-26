export type {
	ComposerAttachments,
	ComposerAttachmentsProps,
	ComposerCommand,
	ComposerHandle,
	ComposerPicker,
	ComposerPickerExports,
	ComposerPickerProps
} from '#lib/extensions/points/composer.ts';
export type { PromptCardProps, PromptEntry, PromptSource } from '#lib/extensions/points/prompts.ts';
export { findAttachmentRenderer, findMessageRenderer } from './points/renderers';
export type {
	AttachmentRenderer,
	AttachmentRendererProps,
	MessageRenderer,
	MessageRendererProps
} from '#lib/extensions/points/renderers.ts';
export type {
	OnboardingStepContribution,
	OnboardingStepProps
} from '#lib/extensions/points/onboarding.ts';
export type { SettingsAction } from './points/settings';
export type { SkillEntry, SkillPermission, SkillSource } from './points/skills';
export type {
	FlowHook,
	FlowInfo,
	ToolCallPermission,
	ToolCallPermissionDetail,
	ToolGroupIdentityProps,
	ToolProvider,
	ToolProviderCall,
	ToolProviderContext,
	ToolProviderEmptyHint,
	ToolProviderEntry
} from '#lib/extensions/points/tools.ts';
export { toolCallPermissionDetail } from '#lib/extensions/points/tools.ts';
export { ExtensionRegistry, extensions } from './registry.svelte';
export type {
	Extension,
	ExtensionContext,
	ExtensionManifest,
	ExtensionPoint,
	ExtensionPoints
} from '#lib/extensions/types.ts';
