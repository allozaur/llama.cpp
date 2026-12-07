/**
 * The tools that run in the browser: the time, the JavaScript sandbox, searching earlier
 * chats, reading media from the working folder, and the browser's `get_info` where
 * llama-server has none.
 */

import { parseToolArguments } from './arguments';
import {
	buildBrowserInfoToolDefinition,
	buildGetDatetimeToolDefinition,
	buildReadMediaToolDefinition,
	buildSearchChatsToolDefinition,
	TOOL_SERVER_LABELS
} from '#lib/constants/index.ts';
import { BuiltInTool, ToolSource } from '#lib/enums/index.ts';
import type { ToolProvider } from '#lib/extensions/points/tools.ts';
import { ReadMediaService } from '#lib/services/read-media.service.ts';
import { SandboxService } from '#lib/services/sandbox.service.ts';
import { SearchChatsService } from '#lib/services/search-chats.service.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { modelsStore } from '#lib/stores/models/index.svelte.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import { toolsStore } from '#lib/stores/tools.svelte.ts';
import type { OpenAIToolDefinition } from '#lib/types/index.ts';
import {
	buildSandboxToolDefinition,
	executeBrowserInfoTool,
	executeGetDatetimeTool
} from '#lib/utils/index.ts';

/**
 * `read_media` runs in the browser on top of the server's `read_file`, so it exists only when
 * that tool is served and the active model can perceive the bytes. The server cannot make this
 * call: it does not know which model the conversation uses.
 */
function readMediaTool(): OpenAIToolDefinition | null {
	if (!toolsStore.hasServerTool(BuiltInTool.SERVER_READ_FILE)) return null;

	const model = modelsStore.selectedModelName ?? modelsStore.models[0]?.model ?? '';

	if (!model) return null;

	const vision = modelsStore.props.modelSupportsVision(model);
	const audio = modelsStore.props.modelSupportsAudio(model);

	if (!vision && !audio) return null;

	return buildReadMediaToolDefinition(vision, audio);
}

function definitions(): OpenAIToolDefinition[] {
	const tools: OpenAIToolDefinition[] = [
		buildGetDatetimeToolDefinition(),
		buildSandboxToolDefinition(!!settingsStore.config.symbolicMathEnabled),
		buildSearchChatsToolDefinition()
	];
	const readMedia = readMediaTool();

	if (readMedia) tools.push(readMedia);

	// llama-server's get_info, when it has one, answers in place of the browser's
	if (!toolsStore.hasServerTool(BuiltInTool.SERVER_GET_INFO)) {
		tools.push(buildBrowserInfoToolDefinition());
	}

	return tools;
}

export const browserToolProvider: ToolProvider = {
	entries: () => definitions().map((definition) => ({ definition })),

	async execute(call, { conversationId, model, signal }) {
		const args = parseToolArguments(call.arguments);

		switch (call.name) {
			case BuiltInTool.BROWSER_GET_DATETIME:
				return executeGetDatetimeTool();
			case BuiltInTool.SERVER_GET_INFO:
				return executeBrowserInfoTool();
			case BuiltInTool.BROWSER_SEARCH_CHATS:
				return SearchChatsService.executeTool(args, conversationId);
			case BuiltInTool.BROWSER_READ_MEDIA:
				return ReadMediaService.executeTool(
					args,
					{
						audio: modelsStore.props.modelSupportsAudio(model),
						vision: modelsStore.props.modelSupportsVision(model)
					},
					signal,
					conversationsStore.activeConversation?.cwd
				);
			default:
				return SandboxService.executeTool(call.name, args, signal);
		}
	},

	isConfigured: () => true,
	label: TOOL_SERVER_LABELS[ToolSource.BROWSER],
	source: ToolSource.BROWSER
};
