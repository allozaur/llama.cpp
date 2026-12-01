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

/** The fill of each part's swatch and of its stretch of the bar. */
export const CONTEXT_PART_COLOR_CLASSES = {
	[CONTEXT_PART.FREE]: 'bg-muted',
	[CONTEXT_PART.MESSAGES]: 'bg-(--blue-550)',
	[CONTEXT_PART.SYSTEM_PROMPT]: 'bg-muted-foreground/60'
} as const;

/** The short list of every tool the model loads its tools from, when they load on demand. */
export const CONTEXT_TOOL_CATALOG_COLOR_CLASS = 'bg-(--amber-250)';

/** Tool groups by where they come from; an MCP server takes the next of CONTEXT_MCP_SERVER_COLOR_CLASSES. */
export const CONTEXT_TOOL_SOURCE_COLOR_CLASSES: Partial<Record<ToolSource, string>> = {
	[ToolSource.BROWSER]: 'bg-(--green-550)',
	[ToolSource.CUSTOM]: 'bg-(--amber-650)',
	[ToolSource.SERVER]: 'bg-(--amber-400)'
};

export const CONTEXT_MCP_SERVER_COLOR_CLASSES = [
	'bg-(--fill-info)',
	'bg-(--fill-info)/70',
	'bg-(--fill-info)/45'
] as const;

/** A rough token count for a text not counted yet, or that no loaded model can count. */
export const CONTEXT_CHARS_PER_TOKEN_ESTIMATE = 4;

/** A part under this share of the context still gets a sliver of the bar. */
export const CONTEXT_PART_MIN_BAR_PERCENT = 0.5;
