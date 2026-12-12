import {
	HUGGING_FACE_MCP_SERVER,
	HUGGING_FACE_RECOMMENDED_MCP_ID
} from '#lib/chat/constants/index.ts';
import context7Icon from '#lib/chat/extensions/mcp/assets/context7.png';
import exaIcon from '#lib/chat/extensions/mcp/assets/exa.png';
import githubDarkIcon from '#lib/chat/extensions/mcp/assets/github-dark.png';
import githubLightIcon from '#lib/chat/extensions/mcp/assets/github-light.png';
import type { RecommendedMCPServer } from '#lib/chat/extensions/mcp/types.ts';

// Suggested MCP servers shown as opt-in cards in the "Add MCP server" dialog.
// Rendering these cards never reaches the upstream domain - favicons come
// from the bundled files in ../assets/ and the URL is only used
// after the user clicks Add.
export const RECOMMENDED_MCP_SERVERS: RecommendedMCPServer[] = [
	{
		description: 'Search the web and fetch full page content as clean markdown.',
		// the icon Exa's server reports once added, so the suggestion and its card match
		iconUrl: exaIcon,
		id: 'exa',
		name: 'Exa',
		url: 'https://mcp.exa.ai/mcp'
	},
	{ ...HUGGING_FACE_MCP_SERVER, id: HUGGING_FACE_RECOMMENDED_MCP_ID },
	{
		description: 'Search repositories, issues, pull requests and interact with code on GitHub.',
		iconUrlDark: githubDarkIcon,
		iconUrlLight: githubLightIcon,
		id: 'github',
		name: 'GitHub',
		needsAuthorization: true,
		url: 'https://api.githubcopilot.com/mcp'
	},
	{
		description: 'Browse up-to-date documentation and code examples for libraries and frameworks.',
		iconUrl: context7Icon,
		id: 'context7',
		name: 'Context7',
		url: 'https://mcp.context7.com/mcp'
	}
];

/** The recommended MCP server that brings web search, for the onboarding's first tasks. */
export const ONBOARDING_WEB_SEARCH_SERVER_ID = 'exa';

/** Recommended MCP servers the onboarding adds with a single switch: the ones that need no token. */
export const ONBOARDING_MCP_SERVERS = RECOMMENDED_MCP_SERVERS.filter(
	(server) => !server.needsAuthorization
);
