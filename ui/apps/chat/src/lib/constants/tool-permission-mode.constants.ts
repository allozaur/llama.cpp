import { ToolPermissionMode } from '#lib/enums/index.ts';

/** How each permission mode reads in its picker. */
export const TOOL_PERMISSION_MODE_UI: Record<
	ToolPermissionMode,
	{ description: string; label: string; shortLabel: string }
> = {
	[ToolPermissionMode.ASK]: {
		description: 'Asks before every tool call',
		label: 'Always ask',
		shortLabel: 'Always ask'
	},
	[ToolPermissionMode.AUTO]: {
		description: 'Asks, unless you always allowed the tool',
		label: 'Auto',
		shortLabel: 'Auto'
	},
	[ToolPermissionMode.BYPASS]: {
		description: 'Runs every tool call without asking',
		label: 'Bypass permissions',
		shortLabel: 'Bypass'
	}
};

/** The order the modes are listed in: the default first, the boldest last. */
export const TOOL_PERMISSION_MODES = [
	ToolPermissionMode.AUTO,
	ToolPermissionMode.ASK,
	ToolPermissionMode.BYPASS
] as const;

/** What is typed to bypass permissions, the second of its two confirmations. */
export const BYPASS_CONFIRMATION_PHRASE = 'YOLO';

export const TOOL_PERMISSION_MODE_TEXT = {
	BYPASS_SURE:
		'Every tool call will run without asking: commands on your computer, file changes and MCP server actions included. Are you absolutely sure?',
	BYPASS_TITLE: 'Bypass permissions?',
	BYPASS_TURN_ON: 'Bypass permissions',
	BYPASS_TYPE: (phrase: string) => `Type ${phrase} to confirm.`,
	CANCEL: 'Cancel',
	CONFIRM: 'Confirm',
	TITLE: 'Tool permissions'
} as const;
