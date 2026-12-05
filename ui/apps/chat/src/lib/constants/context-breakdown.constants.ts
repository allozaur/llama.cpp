import { ToolSource } from '#lib/enums/index.ts';

/** The parts of the context the gauge's panel tells apart. */
export const CONTEXT_PART = {
	FREE: 'free',
	MESSAGES: 'messages',
	SYSTEM_PROMPT: 'system-prompt',
	TOOL_CATALOG: 'tool-catalog'
} as const;

export const CONTEXT_PART_LABELS = {
	[CONTEXT_PART.FREE]: 'Free space',
	[CONTEXT_PART.MESSAGES]: 'Messages',
	[CONTEXT_PART.SYSTEM_PROMPT]: 'System prompt',
	[CONTEXT_PART.TOOL_CATALOG]: 'Tool catalog'
} as const;

/** A tools group's row: the group's own name, then what it is. */
export const CONTEXT_TOOLS_LABEL = (group: string) => `${group} tools`;

/**
 * The fill of each part's swatch and of its stretch of the bar, all from the design system: the
 * status blue, lightened, for the conversation's messages and sand for its system prompt; the
 * status colours, light and dark, for its tools, the computer's in cinder, the Llama brand's one
 * accent orange. Mixes of them give the MCP servers theirs.
 */
export const CONTEXT_PART_COLOR_CLASSES = {
	[CONTEXT_PART.FREE]: 'bg-muted',
	[CONTEXT_PART.MESSAGES]: 'bg-[color-mix(in_oklch,var(--fill-info)_70%,white)]',
	[CONTEXT_PART.SYSTEM_PROMPT]: 'bg-(--sand-400)'
} as const;

/** The short list of every tool the model loads its tools from, when they load on demand: the day sky. */
export const CONTEXT_TOOL_CATALOG_COLOR_CLASS = 'bg-(--art-day-sky)';

/** Tool groups by where they come from; an MCP server takes the next of CONTEXT_MCP_SERVER_COLOR_CLASSES. */
export const CONTEXT_TOOL_SOURCE_COLOR_CLASSES: Partial<Record<ToolSource, string>> = {
	[ToolSource.BROWSER]: 'bg-(--fill-success)',
	[ToolSource.CUSTOM]: 'bg-(--fill-warning)',
	[ToolSource.SERVER]: 'bg-(--art-cinder)'
};

/** MCP servers in turn: cinder's light tint, then a teal and a violet mixed from the status colours. */
export const CONTEXT_MCP_SERVER_COLOR_CLASSES = [
	'bg-(--art-cinder-light)',
	'bg-[color-mix(in_oklch,var(--fill-success)_55%,var(--fill-info))]',
	'bg-[color-mix(in_oklch,var(--fill-danger)_45%,var(--fill-info))]'
] as const;

/** A rough token count for a text not counted yet, or that no loaded model can count. */
export const CONTEXT_CHARS_PER_TOKEN_ESTIMATE = 4;

/** A part under this share of the context still gets a sliver of the bar. */
export const CONTEXT_PART_MIN_BAR_PERCENT = 0.5;
