/**
 * How the advanced settings are laid out: sections by topic, each with titled groups, and
 * the settings few people change in a collapsed block at the section's end. The settings
 * themselves are the registry's (settings.constants.ts); this only says where each one goes.
 * The settings of the first level (the essential ones) are left out here.
 */
import { AGENTIC_ENABLED } from './app.constants';
import {
	SETTINGS_CHAT_SECTIONS,
	SETTINGS_SECTION_SLUGS,
	SETTINGS_SECTION_TITLES
} from './settings.constants';
import { SETTINGS_KEYS } from './settings-keys.constants';
import Bot from '@lucide/svelte/icons/bot';
import MessageSquare from '@lucide/svelte/icons/message-square';
import Mic from '@lucide/svelte/icons/mic';
import Settings from '@lucide/svelte/icons/settings';
import type {
	SettingsFieldConfig,
	SettingsSection,
	SettingsSectionTitle
} from '#lib/types/index.ts';
import type { Component } from 'svelte';

interface SettingsLayoutGroup {
	title: string;
	/** Settings listed in the open. */
	keys?: string[];
	/** Settings few people change, listed in the section's collapsed block. */
	advancedKeys?: string[];
}

interface SettingsLayoutSection {
	icon: Component;
	slug: string;
	title: SettingsSectionTitle;
	/** Only on a server that runs agents. */
	requiresAgent?: boolean;
	/** Every setting of this registry section, drawn by that section's own tab. */
	registrySlug?: string;
	groups: SettingsLayoutGroup[];
}

export interface SettingsFieldGroup {
	title: string;
	fields: SettingsFieldConfig[];
}

/** A section of the advanced settings, with its fields resolved from the registry. */
export interface SettingsAdvancedSection extends SettingsSection {
	groups: SettingsFieldGroup[];
	advancedGroups: SettingsFieldGroup[];
}

/** Where a registry setting that no group names ends up, so none is lost. */
const OTHER_GROUP_TITLE = 'Other';
const SETTINGS_ADVANCED_LAYOUT: SettingsLayoutSection[] = [
	{
		groups: [
			{ keys: [SETTINGS_KEYS.API_KEY], title: 'Server' },
			{
				advancedKeys: [SETTINGS_KEYS.SHOW_BUILD_VERSION, SETTINGS_KEYS.CUSTOM_CSS],
				keys: [
					SETTINGS_KEYS.ALWAYS_SHOW_SIDEBAR_ON_DESKTOP,
					SETTINGS_KEYS.SESSION_TABS,
					SETTINGS_KEYS.SINGLE_ROW_CHAT_FORM
				],
				title: 'Interface'
			},
			{
				keys: [SETTINGS_KEYS.SHOW_MODELS_MANAGER, SETTINGS_KEYS.USE_HUGGING_FACE_HUB],
				title: 'Models'
			},
			{
				advancedKeys: [
					SETTINGS_KEYS.SHOW_RAW_MODEL_NAMES,
					SETTINGS_KEYS.SHOW_MODEL_QUANTIZATION,
					SETTINGS_KEYS.SHOW_MODEL_TAGS,
					SETTINGS_KEYS.SHOW_MODEL_CAPABILITIES_IN_SELECTOR,
					SETTINGS_KEYS.SHOW_MODEL_BADGES_IN_SELECTOR,
					SETTINGS_KEYS.SHOW_MODEL_ORG_NAME,
					SETTINGS_KEYS.SHOW_MODEL_ORG_NAME_ON_MOBILE,
					SETTINGS_KEYS.GROUP_MODELS_BY_FAMILY
				],
				title: 'Model names'
			}
		],
		icon: Settings,
		slug: SETTINGS_SECTION_SLUGS.GENERAL,
		title: SETTINGS_SECTION_TITLES.GENERAL
	},
	{
		groups: [
			{
				advancedKeys: [SETTINGS_KEYS.PASTE_LONG_TEXT_TO_FILE_LEN],
				keys: [SETTINGS_KEYS.LIVE_MARKDOWN_PREVIEW, SETTINGS_KEYS.AUTO_MIC_ON_EMPTY],
				title: 'Input'
			},
			{
				keys: [
					SETTINGS_KEYS.TITLE_GENERATION_USE_FIRST_LINE,
					SETTINGS_KEYS.TITLE_GENERATION_PROMPT
				],
				title: 'Conversations'
			},
			{
				advancedKeys: [
					SETTINGS_KEYS.FULL_HEIGHT_CODE_BLOCKS,
					SETTINGS_KEYS.SHOW_FULL_PATH_IN_MENTIONS,
					SETTINGS_KEYS.SHOW_RAW_OUTPUT_SWITCH
				],
				keys: [
					SETTINGS_KEYS.RENDER_USER_CONTENT_AS_MARKDOWN,
					SETTINGS_KEYS.RENDER_THINKING_AS_MARKDOWN
				],
				title: 'Messages'
			},
			{
				advancedKeys: [SETTINGS_KEYS.DISABLE_AUTO_SCROLL],
				keys: [
					SETTINGS_KEYS.SHOW_THOUGHT_IN_PROGRESS,
					SETTINGS_KEYS.SHOW_TOOL_CALL_IN_PROGRESS,
					SETTINGS_KEYS.ALWAYS_SHOW_TOOL_CALL_CONTENT
				],
				title: 'While generating'
			},
			{
				keys: [SETTINGS_KEYS.SHOW_AGENTIC_TURN_STATS, SETTINGS_KEYS.ALWAYS_SHOW_MESSAGE_STATS],
				title: 'Statistics'
			},
			{
				advancedKeys: [
					SETTINGS_KEYS.PDF_AS_IMAGE,
					SETTINGS_KEYS.PDF_DPI,
					SETTINGS_KEYS.MAX_IMAGE_RESOLUTION,
					SETTINGS_KEYS.COPY_TEXT_ATTACHMENTS_AS_PLAIN_TEXT
				],
				title: 'Attachments'
			},
			{
				advancedKeys: [
					SETTINGS_KEYS.DISABLE_REASONING_PARSING,
					SETTINGS_KEYS.EXCLUDE_REASONING_FROM_CONTEXT,
					SETTINGS_KEYS.PRE_ENCODE_CONVERSATION,
					SETTINGS_KEYS.CUSTOM_JSON
				],
				title: 'Requests'
			}
		],
		icon: MessageSquare,
		slug: SETTINGS_SECTION_SLUGS.CHAT,
		title: SETTINGS_SECTION_TITLES.CHAT
	},
	{
		groups: [
			{
				keys: [
					SETTINGS_KEYS.AGENTIC_MAX_TURNS,
					SETTINGS_KEYS.AGENTIC_AUTO_COMPACT,
					SETTINGS_KEYS.AGENTIC_AUTO_COMPACT_BUDGET_PERCENT
				],
				title: 'Agent loop'
			},
			{
				advancedKeys: [SETTINGS_KEYS.MCP_REQUEST_TIMEOUT_SECONDS],
				keys: [SETTINGS_KEYS.ENABLE_MCP],
				title: 'MCP servers'
			},
			{
				advancedKeys: [SETTINGS_KEYS.TOOL_CALL_SHOWN_ARG, SETTINGS_KEYS.SYMBOLIC_MATH_ENABLED],
				title: 'Tool calls'
			},
			{
				advancedKeys: [SETTINGS_KEYS.COMPACTION_PROMPT, SETTINGS_KEYS.COMPACTION_PRESERVED_STEPS],
				title: 'Compaction'
			},
			{ advancedKeys: [SETTINGS_KEYS.MENTION_SEARCH_MAX_DEPTH], title: 'Files' }
		],
		icon: Bot,
		requiresAgent: true,
		slug: SETTINGS_SECTION_SLUGS.AGENTIC,
		title: SETTINGS_SECTION_TITLES.AGENTIC
	},
	{
		groups: [],
		icon: Mic,
		registrySlug: SETTINGS_SECTION_SLUGS.VOICE,
		slug: SETTINGS_SECTION_SLUGS.VOICE,
		title: SETTINGS_SECTION_TITLES.VOICE
	}
];

/**
 * The advanced settings' sections with their fields, for a server that does or does not run
 * agents. A section or group left with no field is dropped; a registry setting no group
 * names is listed under Other in the first section.
 */
export function settingsAdvancedSections(serverOffersTools: boolean): SettingsAdvancedSection[] {
	const all = SETTINGS_CHAT_SECTIONS.flatMap((section) => section.fields ?? []).filter(
		(field) => !field.isEssential
	);
	const byKey = new Map(all.map((field) => [field.key, field]));
	const placed = new Set<string>();
	const resolve = (title: string, keys: string[] = []): SettingsFieldGroup => ({
		fields: keys.flatMap((key) => {
			const field = byKey.get(key);

			if (!field) return [];

			placed.add(key);

			return [field];
		}),
		title
	});
	const hasFields = (group: SettingsFieldGroup) => group.fields.length > 0;
	const sections = SETTINGS_ADVANCED_LAYOUT.filter(
		(section) => !section.requiresAgent || (AGENTIC_ENABLED && serverOffersTools)
	).map((section): SettingsAdvancedSection => {
		const own = section.registrySlug
			? (SETTINGS_CHAT_SECTIONS.find((entry) => entry.slug === section.registrySlug)?.fields ?? [])
					.filter((field) => !field.isEssential)
					.map((field) => field.key)
			: [];
		const groups = [
			...section.groups.map((group) => resolve(group.title, group.keys)),
			resolve(section.title, own)
		].filter(hasFields);

		return {
			advancedGroups: section.groups
				.map((group) => resolve(group.title, group.advancedKeys))
				.filter(hasFields),
			fields: groups.flatMap((group) => group.fields),
			groups,
			icon: section.icon,
			slug: section.slug,
			title: section.title
		};
	});
	// the agent's settings stay out of a plain chat, placed or not
	const agentKeys = new Set(
		SETTINGS_ADVANCED_LAYOUT.filter((section) => section.requiresAgent).flatMap((section) =>
			section.groups.flatMap((group) => [...(group.keys ?? []), ...(group.advancedKeys ?? [])])
		)
	);
	const others = all.filter((field) => !placed.has(field.key) && !agentKeys.has(field.key));

	if (others.length > 0 && sections[0]) {
		sections[0].groups.push({ fields: others, title: OTHER_GROUP_TITLE });
	}

	return sections.filter(
		(section) => section.groups.length > 0 || section.advancedGroups.length > 0
	);
}
