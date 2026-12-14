import { GROUP_NAME_MAX_LENGTH } from './groups.constants';
import { BuiltInTool, JsonSchemaType, ToolCallType, ToolSource } from '#lib/chat/enums/index.ts';
import type { OpenAIToolDefinition } from '#lib/chat/types/index.ts';

export const UPDATE_SESSION_TOOL_NAME = BuiltInTool.BROWSER_UPDATE_SESSION;

/** Key of the tool in the tool lists, same format as toolsStore.toolKey */
export const UPDATE_SESSION_TOOL_KEY = `${ToolSource.BROWSER}:${UPDATE_SESSION_TOOL_NAME}`;

export const UPDATE_SESSION_TITLE_MAX_CHARS = 200;

/** Longest summary kept: one line under the session's title in the sidebar. */
export const UPDATE_SESSION_SUMMARY_MAX_CHARS = 200;

export const UPDATE_SESSION_ID_MAX_CHARS = 200;

/** A line break or a run of spaces, folded into one space: title and summary are one line. */
export const UPDATE_SESSION_WHITESPACE_REGEX = /\s+/g;

const DESCRIPTION = `Manage sessions in the user's sidebar. Required at the end of every turn: as your last tool call, set the current session's summary, one line on what it is about and where it stands now, in plain words, no markdown, in the user's language. It is shown under the session's title.
It also changes a session's title, its group, and whether it is pinned or archived. Without conv_id the current session is changed; other sessions' conv_id are shown by search_chats. Give only the fields to change.
A session and the sub-sessions under it share one group. A session that joins a group is no longer pinned or archived.`;

/** Added to the system prompt of every agent turn that offers update_session: models skip a duty
 *  that only the tool's description states. */
export const UPDATE_SESSION_SYSTEM_INSTRUCTION =
	"Before you end every turn, call update_session with a new summary of this session: one line on what it is about and where it stands now, in plain words, in the user's language. It is shown under the session's title in the sidebar.";

/** Between the system prompt and the instruction added after it. */
export const UPDATE_SESSION_INSTRUCTION_SEPARATOR = '\n\n';

export function buildUpdateSessionToolDefinition(): OpenAIToolDefinition {
	return {
		function: {
			description: DESCRIPTION,
			name: UPDATE_SESSION_TOOL_NAME,
			parameters: {
				properties: {
					archived: {
						description: 'Hide from, or bring back to, the sidebar',
						type: JsonSchemaType.BOOLEAN
					},
					conv_id: {
						description:
							'conv_id of the session, as search_chats shows it; default: the current session',
						type: JsonSchemaType.STRING
					},
					group: {
						description: `Name of the sidebar group to move the session into, created when missing, max ${GROUP_NAME_MAX_LENGTH} chars; "" takes it out of its group`,
						type: JsonSchemaType.STRING
					},
					pinned: { type: JsonSchemaType.BOOLEAN },
					summary: {
						description: `What the session is about and where it stands, max ${UPDATE_SESSION_SUMMARY_MAX_CHARS} chars; "" clears it`,
						type: JsonSchemaType.STRING
					},
					title: {
						description: `Session title, max ${UPDATE_SESSION_TITLE_MAX_CHARS} chars`,
						type: JsonSchemaType.STRING
					}
				},
				required: [],
				type: JsonSchemaType.OBJECT
			}
		},
		type: ToolCallType.FUNCTION
	};
}
