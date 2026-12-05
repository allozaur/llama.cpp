import AppWindow from '@lucide/svelte/icons/app-window';
import Laptop from '@lucide/svelte/icons/laptop';
import { ToolEnvironment, ToolSource } from '#lib/enums/tools.enums.ts';
import type { Component } from 'svelte';

/** The group that holds the tools Llama Chat comes with, wherever they run. */
export const BUILT_IN_TOOLS_GROUP_KEY = 'built-in';
export const BUILT_IN_TOOLS_LABEL = 'Built-in';
/** The Llama logo's size where the Built-in group has an icon's slot, a group icon's size. */
export const BUILT_IN_TOOLS_LOGO_SIZE = 'var(--size-icon-md)';
/**
 * The Llama icon as a character of Llama Sans, the smaller of its two sizes (U+E000, at cap
 * height): set before the Built-in group's label, it takes the label's size, colour and weight.
 */
export const BUILT_IN_TOOLS_LOGO_GLYPH = '\uE000';

/**
 * Where the tools of a source run. A tool is built in when its source is here; the tools of
 * an MCP server and the ones written as JSON schema run elsewhere and have no environment.
 */
export const TOOL_SOURCE_ENVIRONMENT: Partial<Record<ToolSource, ToolEnvironment>> = {
	[ToolSource.BROWSER]: ToolEnvironment.BROWSER,
	[ToolSource.SERVER]: ToolEnvironment.COMPUTER
};

/**
 * Tool sources that start switched off until someone turns them on. The Computer reads and
 * changes files and runs commands, so it is opt-in even when llama-server runs with --agent.
 */
export const DEFAULT_DISABLED_TOOL_SOURCES: readonly ToolSource[] = [ToolSource.SERVER];

/** How an environment is shown, in the order the built-in tools are listed. */
export const TOOL_ENVIRONMENT_UI: Record<
	ToolEnvironment,
	{ description: string; icon: Component; label: string }
> = {
	[ToolEnvironment.BROWSER]: {
		description: 'Runs in this browser tab and reaches nothing outside it',
		icon: AppWindow,
		label: 'Browser'
	},
	[ToolEnvironment.COMPUTER]: {
		description: 'Reads and changes files and runs commands on the machine llama-server runs on',
		icon: Laptop,
		label: 'Computer'
	}
};
