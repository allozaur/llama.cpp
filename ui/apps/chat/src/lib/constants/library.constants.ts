import ListPlusIcon from '@lucide/svelte/icons/list-plus';
import MessageSquareIcon from '@lucide/svelte/icons/message-square';
import ReplaceIcon from '@lucide/svelte/icons/replace';
import { PromptUse } from '#lib/enums/index.ts';
import type { Component } from 'svelte';

/** Id of the library as a source of prompts. */
export const PROMPT_LIBRARY_SOURCE_ID = 'library';

/** How the library is named where a prompt's source shows. */
export const PROMPT_LIBRARY_LABEL = 'Library';

/** Id of the chat form's prompt picker, which `/prompt` opens. */
export const PROMPTS_PICKER_ID = 'prompts';

/** A prompt list this long gets a search field. */
export const PROMPT_SEARCH_MIN_ITEMS = 4;

/** Rows drawn in place of a source's prompts until it has listed them. */
export const PROMPT_SKELETON_ROWS = 2;

/** What a prompt picked in the chat form's Prompt list can be used for, in order. */
export const PROMPT_USE_OPTIONS: {
	description: string;
	icon: Component<{ class?: string }>;
	label: string;
	/** Offered only while the chat has a system message to add to. */
	needsSystemMessage?: boolean;
	use: PromptUse;
}[] = [
	{
		description: 'Attached to the message you write',
		icon: MessageSquareIcon,
		label: 'Send in message',
		use: PromptUse.MESSAGE
	},
	{
		description: 'After the current system message',
		icon: ListPlusIcon,
		label: 'Add to system message',
		needsSystemMessage: true,
		use: PromptUse.SYSTEM_APPEND
	},
	{
		description: 'In place of the system message',
		icon: ReplaceIcon,
		label: 'Use as system message',
		use: PromptUse.SYSTEM_REPLACE
	}
];

/** Under the prompt dialog's fields: where a saved prompt is used. */
export const PROMPT_DIALOG_HINT = 'Use it from the + menu or with /prompt.';

/** How much of a prompt's text its row shows. */
export const PROMPT_EXCERPT_MAX_LENGTH = 160;

export const PROMPT_NAME_MAX_LENGTH = 200;
export const PROMPT_DESCRIPTION_MAX_LENGTH = 300;
