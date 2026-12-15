/** What the MCP extension needs to name for the skills MCP servers publish (SEP-2640). */

import { STORAGE_APP_NAME } from '#lib/constants/storage.constants.ts';

/** How long a listing is kept when the server gives no `ttlMs` (older protocol versions). */
export const MCP_SKILLS_DEFAULT_TTL_MS = 5 * 60 * 1000;

/** `resources` of a skill whose files are generated on demand: no digests, nothing to verify. */
export const MCP_SKILL_DYNAMIC_RESOURCES = 'dynamic';

/** The file every skill has, and the end of every skill URI. */
export const MCP_SKILL_MANIFEST_NAME = 'SKILL.md';

/** Where the approved skills are remembered, in localStorage. */
export const MCP_SKILL_APPROVALS_LOCALSTORAGE_KEY = `${STORAGE_APP_NAME}.mcpSkillApprovals`;

export const MCP_SKILLS_PICKER_ID = 'mcp-skills';

/** The group the skill tools are listed under and switched off with. */
export const MCP_SKILLS_TOOL_GROUP_ID = 'skills';
export const MCP_SKILLS_TOOL_GROUP_LABEL = 'MCP Skills';

/** The tools the model reaches skills through. */
export enum McpSkillTool {
	LIST = 'list_skills',
	LOAD = 'load_skill'
}

/** The arguments of {@link McpSkillTool.LOAD}. */
export enum McpSkillToolArgument {
	FILE = 'file',
	SERVER = 'server',
	URI = 'uri'
}
