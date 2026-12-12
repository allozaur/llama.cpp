import AppWindow from '@lucide/svelte/icons/app-window';
import Laptop from '@lucide/svelte/icons/laptop';
import { BuiltInTool, ToolEnvironment, ToolSource } from '#lib/chat/enums/index.ts';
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
	[ToolSource.HARNESS]: ToolEnvironment.COMPUTER,
	[ToolSource.SERVER]: ToolEnvironment.COMPUTER
};

/**
 * Tools that run without asking from the start: they only read the time, where Llama Chat runs
 * and the chats already in it, or file sessions in the sidebar. Runtime info is listed for both of the places that answer it.
 * Run JavaScript runs code the model wrote, so it asks first, as every other tool does.
 */
export const DEFAULT_ALWAYS_ALLOWED_TOOL_KEYS: readonly string[] = [
	`${ToolSource.BROWSER}:${BuiltInTool.BROWSER_GET_DATETIME}`,
	`${ToolSource.BROWSER}:${BuiltInTool.BROWSER_SEARCH_CHATS}`,
	`${ToolSource.BROWSER}:${BuiltInTool.BROWSER_UPDATE_SESSION}`,
	`${ToolSource.BROWSER}:${BuiltInTool.SERVER_GET_INFO}`,
	`${ToolSource.SERVER}:${BuiltInTool.SERVER_GET_INFO}`
];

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
