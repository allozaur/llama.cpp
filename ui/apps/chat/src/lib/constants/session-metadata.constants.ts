import { BuiltInTool, JsonSchemaType, ToolCallType, ToolSource } from '#lib/enums/index.ts';
import type { OpenAIToolDefinition } from '#lib/types/index.ts';

export const SESSION_METADATA_TOOL_NAME = BuiltInTool.BROWSER_UPDATE_SESSION;

/** Key of the tool in the disabled tools lists, same format as toolsStore.toolKey */
export const SESSION_METADATA_TOOL_KEY = `${ToolSource.BROWSER}:${SESSION_METADATA_TOOL_NAME}`;

/** A title is one sidebar line; a summary is one line under it */
export const SESSION_METADATA_TITLE_MAX_CHARS = 200;
export const SESSION_METADATA_SUMMARY_MAX_CHARS = 240;

const DESCRIPTION = `Edit the metadata of a session (a saved chat): its title and the summary shown under it in the sidebar.
- The session you are in is the target unless session_id names another one; search_chats reports the session_id of every chat.
- summary is the one-line gist of what the session is about. Write it once the topic is settled, in the user's language, and keep it to a sentence: it is shown under the title and read back by search_chats.
- Pass only the fields you mean to change. An empty string clears a field.
- The working directory is not editable here; it changes through the chat form, which tells the user each time it moves.`;

export function buildSessionMetadataToolDefinition(): OpenAIToolDefinition {
	return {
		function: {
			description: DESCRIPTION,
			name: SESSION_METADATA_TOOL_NAME,
			parameters: {
				maxProperties: 3,
				minProperties: 1,
				properties: {
					session_id: {
						description: 'Session to edit; defaults to the one you are in',
						type: JsonSchemaType.STRING
					},
					summary: {
						description: `New summary, max ${SESSION_METADATA_SUMMARY_MAX_CHARS} chars; empty clears it`,
						type: JsonSchemaType.STRING
					},
					title: {
						description: `New title, max ${SESSION_METADATA_TITLE_MAX_CHARS} chars`,
						type: JsonSchemaType.STRING
					}
				},
				type: JsonSchemaType.OBJECT
			}
		},
		type: ToolCallType.FUNCTION
	};
}
