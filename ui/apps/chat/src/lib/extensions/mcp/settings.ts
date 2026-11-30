import type { ExtensionContext } from '../types';
import McpLogo from './components/McpLogo.svelte';
import SettingsMcpServers from './components/settings/SettingsMcpServers.svelte';

const MCP_SERVERS_ACTION_ID = 'mcp-servers';
/** Name of the MCP servers page in the Connectors section. */
const MCP_SERVERS_PAGE_TITLE = 'MCP servers';

/** The MCP servers' page, in the Connectors section: an empty state until a server is added. */
export function contributeSettings(ctx: ExtensionContext): void {
	ctx.contribute('settingsActions', {
		icon: McpLogo,
		id: MCP_SERVERS_ACTION_ID,
		page: SettingsMcpServers,
		title: MCP_SERVERS_PAGE_TITLE
	});
}
