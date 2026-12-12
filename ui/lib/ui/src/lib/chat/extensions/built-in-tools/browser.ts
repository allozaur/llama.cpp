/**
 * The tools that run in the browser: the time, the JavaScript sandbox, searching earlier
 * chats, managing sessions, reading media from the working folder, listing and loading skills, and
 * the browser's `get_info` where llama-server has none. They are offered with Enable MCP on, or when
 * llama-server offers its own tools (`--agent` or `--tools`), so a plain chat gives the model no
 * tools.
 */

import {
	buildBrowserInfoToolDefinition,
	buildGetDatetimeToolDefinition,
	buildReadMediaToolDefinition,
	buildSearchChatsToolDefinition,
	buildUpdateSessionToolDefinition,
	SETTINGS_KEYS,
	TOOL_SERVER_LABELS
} from '#lib/chat/constants/index.ts';
import { BuiltInTool, ToolSource } from '#lib/chat/enums/index.ts';
import { parseToolArguments } from '#lib/chat/extensions/built-in-tools/arguments.ts';
import { conversationCwd } from '#lib/chat/extensions/built-in-tools/cwd.ts';
import type { ToolProvider, ToolProviderCall } from '#lib/chat/extensions/points/tools.ts';
import {
	SandboxService,
	SearchChatsService,
	UpdateSessionService
} from '#lib/chat/services/index.ts';
import { ReadMediaService } from '#lib/chat/services/read-media.service.ts';
import {
	SKILL_TOOL_DEFINITIONS,
	SkillToolsService
} from '#lib/chat/services/skill-tools.service.ts';
import { agentMode } from '#lib/chat/stores/agent-mode.svelte.ts';
import { harnessStore } from '#lib/chat/stores/harness.svelte.ts';
import { modelsStore, settingsStore, toolsStore } from '#lib/chat/stores/index.ts';
import type { OpenAIToolDefinition } from '#lib/chat/types/index.ts';
import {
	buildSandboxToolDefinition,
	executeBrowserInfoTool,
	executeGetDatetimeTool
} from '#lib/chat/utils/index.ts';

/**
 * `read_media` runs in the browser on top of the server's `read_file`, so it exists only when
 * that tool is served and the active model can perceive the bytes. The server cannot make this
 * call: it does not know which model the conversation uses.
 */
function readMediaTool(): OpenAIToolDefinition | null {
	// a coding agent reads media with its own tools, and takes only text from the browser's
	if (harnessStore.isHosted) return null;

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
		buildSearchChatsToolDefinition(),
		buildUpdateSessionToolDefinition()
	];
	const readMedia = readMediaTool();

	if (readMedia) tools.push(readMedia);

	// the skills of the machine's folders and of the extensions' sources, such as MCP servers
	if (SkillToolsService.isOnOffer) tools.push(...SKILL_TOOL_DEFINITIONS);

	// llama-server's get_info, when it has one, answers in place of the browser's
	if (!toolsStore.hasServerTool(BuiltInTool.SERVER_GET_INFO)) {
		tools.push(buildBrowserInfoToolDefinition());
	}

	return tools;
}

export const browserToolProvider: ToolProvider = {
	enabled: () => agentMode.fromServer || settingsStore.config[SETTINGS_KEYS.ENABLE_MCP] !== false,
	entries: () =>
		definitions().map((definition) => ({
			// a load asks for the skill it names, not for the tool
			...(definition.function.name === BuiltInTool.BROWSER_LOAD_SKILL && {
				callPermission: (call: ToolProviderCall) => SkillToolsService.callPermission(call)
			}),
			definition
		})),

	async execute(call, { conversationId, model, signal }) {
		const args = parseToolArguments(call.arguments);

		switch (call.name) {
			case BuiltInTool.BROWSER_GET_DATETIME:
				return executeGetDatetimeTool();
			case BuiltInTool.SERVER_GET_INFO:
				return executeBrowserInfoTool();
			case BuiltInTool.BROWSER_LIST_SKILLS:
			case BuiltInTool.BROWSER_LOAD_SKILL:
				return SkillToolsService.execute(call);
			case BuiltInTool.BROWSER_SEARCH_CHATS:
				return SearchChatsService.executeTool(args, conversationId);
			case BuiltInTool.BROWSER_UPDATE_SESSION:
				return UpdateSessionService.executeTool(args, conversationId);
			case BuiltInTool.BROWSER_READ_MEDIA:
				return ReadMediaService.executeTool(
					args,
					{
						audio: modelsStore.props.modelSupportsAudio(model),
						vision: modelsStore.props.modelSupportsVision(model)
					},
					signal,
					conversationCwd(conversationId)
				);
			default:
				return SandboxService.executeTool(call.name, args, signal);
		}
	},

	isConfigured: () => true,
	label: TOOL_SERVER_LABELS[ToolSource.BROWSER],
	source: ToolSource.BROWSER
};
