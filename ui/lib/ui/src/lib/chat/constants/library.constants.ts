import FileIcon from '@lucide/svelte/icons/file';
import AudioIcon from '@lucide/svelte/icons/file-headphone';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import ImageIcon from '@lucide/svelte/icons/image';
import ListPlusIcon from '@lucide/svelte/icons/list-plus';
import MessageSquareIcon from '@lucide/svelte/icons/message-square';
import ReplaceIcon from '@lucide/svelte/icons/replace';
import VideoIcon from '@lucide/svelte/icons/video';
import { AttachmentType, LibraryTab, PromptEditorView, PromptUse } from '#lib/chat/enums/index.ts';
import type { Component } from 'svelte';

/** The Library's tabs, in order. */
export const LIBRARY_TABS: { label: string; search: string; value: LibraryTab }[] = [
	{ label: 'Prompts', search: 'Search prompts', value: LibraryTab.PROMPTS },
	{ label: 'Attachments', search: 'Search attachments', value: LibraryTab.ATTACHMENTS },
	{ label: 'Skills', search: 'Search skills', value: LibraryTab.SKILLS }
];

/** The mark of a file in the Library's attachments, by its kind. */
export const LIBRARY_ATTACHMENT_ICONS: Partial<Record<AttachmentType, Component>> = {
	[AttachmentType.AUDIO]: AudioIcon,
	[AttachmentType.IMAGE]: ImageIcon,
	[AttachmentType.LEGACY_CONTEXT]: FileTextIcon,
	[AttachmentType.PDF]: FileIcon,
	[AttachmentType.TEXT]: FileTextIcon,
	[AttachmentType.VIDEO]: VideoIcon
};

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

/** Messages read per page of the Library's attachments: enough to fill a screen. */
export const LIBRARY_ATTACHMENTS_PAGE_SIZE = 24;

/** The narrowest a column of the attachments grid gets, which sets how many fit. */
export const LIBRARY_ATTACHMENTS_COLUMN_MIN_WIDTH_PX = 220;

/** A phone still shows the files side by side. */
export const LIBRARY_ATTACHMENTS_MIN_COLUMNS = 2;

/** How long typing rests before the attachments are searched. */
export const LIBRARY_ATTACHMENTS_SEARCH_DEBOUNCE_MS = 200;

/** How much of a text attachment its tile shows. */
export const LIBRARY_TEXT_PREVIEW_CHARS = 600;

/** How far before the end of the grid the next page starts loading. */
export const LIBRARY_LOAD_MORE_MARGIN = '600px';

/** The folder library prompts are kept in as markdown files, on the machine llama-server runs on. */
export const PROMPT_FILES_FOLDER = '~/.llama/prompts';

/** The prompt files of the folder itself; a folder inside it is not read. */
export const PROMPT_FILES_GLOB = '*.md';
export const PROMPT_FILES_MAX_DEPTH = 1;

/** How many prompt files a sync reads at most. */
export const PROMPT_FILES_LIMIT = 500;

/** What `file_glob_search` says of a folder that is not there yet, which has no files. */
export const PROMPT_FILES_MISSING_FOLDER_ERROR = 'does not exist';

export const PROMPT_FILES_SYNC_LABEL = `Synced with ${PROMPT_FILES_FOLDER}`;

/** The views of the prompt dialog, in order. */
export const PROMPT_EDITOR_VIEWS: { label: string; value: PromptEditorView }[] = [
	{ label: 'Editor', value: PromptEditorView.FIELDS },
	{ label: 'Markdown', value: PromptEditorView.MARKDOWN }
];

export const PROMPT_CONTENT_PLACEHOLDER = 'Review this change for...';
