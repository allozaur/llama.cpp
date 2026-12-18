import {
	ENVIRONMENT_OS_FIELD,
	ENVIRONMENT_OS_HOST_INDEX,
	WHITESPACE_REGEX
} from '#lib/constants/index.ts';
import { BuiltInTool } from '#lib/enums/index.ts';
import { ToolsService } from '#lib/services/tools.service.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { toolsStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';

/** Asks each environment for its computer's name with the `get_info` tool once its socket is open: environments are named by it. */
export function useComputerName() {
	$effect(() => {
		void agentMode.key;

		if (!serverSessions.connected || !toolsStore.hasServerTool(BuiltInTool.SERVER_GET_INFO)) return;

		const controller = new AbortController();
		const environment = serverSessions.environment;

		void ToolsService.executeToolRaw(BuiltInTool.SERVER_GET_INFO, {}, controller.signal)
			.then((info) => {
				if (controller.signal.aborted) return;

				const os = info[ENVIRONMENT_OS_FIELD];

				if (typeof os !== 'string') return;

				agentServers.name(environment, os.split(WHITESPACE_REGEX)[ENVIRONMENT_OS_HOST_INDEX] ?? '');
			})
			.catch(() => {});

		return () => controller.abort();
	});
}
