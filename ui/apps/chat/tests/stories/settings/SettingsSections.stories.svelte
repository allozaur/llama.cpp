<script lang="ts" module>
	import DialogSettingsChat from '@ggml-org/llama-ui/chat/components/app/dialogs/DialogSettingsChat.svelte';
	import { SETTINGS_SECTIONS } from '@ggml-org/llama-ui/chat/constants/index.ts';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	// one story per settings section, each opening the dialog on that section
	const { Story } = defineMeta({
		component: DialogSettingsChat,
		parameters: {
			layout: 'fullscreen'
		},
		title: 'Llama Chat/Settings/Sections'
	});
</script>

<Story args={{ initialSection: SETTINGS_SECTIONS.GENERAL.slug, open: true }} name="General" />

<Story args={{ initialSection: SETTINGS_SECTIONS.DISPLAY.slug, open: true }} name="Display" />

<Story args={{ initialSection: SETTINGS_SECTIONS.VOICE.slug, open: true }} name="Voice" />

<Story args={{ initialSection: SETTINGS_SECTIONS.AGENTIC.slug, open: true }} name="Agent" />

<Story args={{ initialSection: SETTINGS_SECTIONS.IMPORT_EXPORT.slug, open: true }} name="Data" />

<Story args={{ initialSection: SETTINGS_SECTIONS.DEVELOPER.slug, open: true }} name="Developer" />
