import { OnboardingStep } from '#lib/chat/enums/index.ts';
import McpOnboardingServers from '#lib/chat/extensions/mcp/components/McpOnboardingServers.svelte';
import {
	ONBOARDING_MCP_SERVERS,
	ONBOARDING_WEB_SEARCH_SERVER_ID
} from '#lib/chat/extensions/mcp/constants/index.ts';
import { mcpStore } from '#lib/chat/extensions/mcp/stores/index.svelte.ts';
import type { ExtensionContext } from '#lib/chat/extensions/types.ts';
import type { MCPServerSettingsEntry } from '#lib/chat/types/index.ts';
import { canonicalizeServerUrl } from '#lib/chat/utils/index.ts';

/** The saved server a URL was added as, if it was. */
export function findAddedServer(url: string): MCPServerSettingsEntry | undefined {
	const target = canonicalizeServerUrl(url);

	return mcpStore.getServers().find((entry) => canonicalizeServerUrl(entry.url) === target);
}

/** The onboarding's power-ups step: the recommended servers that need no token, while one is not added. */
export function contributeOnboarding(ctx: ExtensionContext): void {
	ctx.contribute('onboardingSteps', {
		applies: () => ONBOARDING_MCP_SERVERS.some((server) => !findAddedServer(server.url)),
		body: McpOnboardingServers,
		step: OnboardingStep.POWER_UPS,
		webSearch: () => {
			const server = ONBOARDING_MCP_SERVERS.find(
				({ id }) => id === ONBOARDING_WEB_SEARCH_SERVER_ID
			);

			return Boolean(server && findAddedServer(server.url));
		}
	});
}
