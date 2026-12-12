/** Pages of the phone's Add to chat sheet: its menu, the prompts and what a picked one is used for, the skills, the tools settings and the working directory. */
export enum AddSheetPage {
	PROMPT_USE = 'prompt-use',
	PROMPTS = 'prompts',
	ROOT = 'root',
	SKILLS = 'skills',
	TOOLS = 'tools',
	WORKING_DIRECTORY = 'working-directory'
}

/** Pages of the phone's model picker: the models in reach and all of them. */
export enum ModelsSheetPage {
	ALL = 'all',
	ROOT = 'root'
}

/** Pages of the phone's settings sheet. */
export enum SettingsSheetPage {
	ADVANCED = 'advanced',
	ROOT = 'root',
	SECTION = 'section',
	// the tools views, which the add sheet draws as its Tools pages
	TOOL = 'tool',
	TOOL_GROUP = 'tool-group',
	TOOLS = 'tools'
}
