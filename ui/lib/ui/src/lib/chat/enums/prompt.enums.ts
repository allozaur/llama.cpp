/**
 * How a system message made from a library prompt differs from that prompt.
 */
export enum PromptDrift {
	/** The prompt changed after the message, so the library is the newer side. */
	LIBRARY = 'library',
	/** The message changed after the prompt, so the message is the newer side. */
	MESSAGE = 'message',
	/** The prompt was deleted, or never existed. */
	MISSING = 'missing',
	/** The message and the prompt have the same text. */
	NONE = 'none'
}

/** What a prompt picked in the chat form's Prompt list is used for. */
export enum PromptUse {
	/** Attached to the message being written, and sent with it. */
	MESSAGE = 'message',
	/** Added after the chat's system message. */
	SYSTEM_APPEND = 'system-append',
	/** Takes the place of the chat's system message. */
	SYSTEM_REPLACE = 'system-replace'
}

/** How the prompt dialog shows a prompt: as fields, or as the markdown file it is kept in. */
export enum PromptEditorView {
	FIELDS = 'fields',
	MARKDOWN = 'markdown'
}
