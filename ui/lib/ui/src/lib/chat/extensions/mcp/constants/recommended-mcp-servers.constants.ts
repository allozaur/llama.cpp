import {
	HUGGING_FACE_MCP_SERVER,
	HUGGING_FACE_RECOMMENDED_MCP_ID
} from '#lib/chat/constants/index.ts';
import type { RecommendedMCPServer } from '#lib/chat/extensions/mcp/types.ts';
import { asset } from '$app/paths';

// Suggested MCP servers shown as opt-in cards in the "Add MCP server" dialog.
// Rendering these cards never reaches the upstream domain - favicons come
// from local bundles in static/recommended-mcp/ and the URL is only used
// after the user clicks Add.
export const RECOMMENDED_MCP_SERVERS: RecommendedMCPServer[] = [
	{
		description: 'Search the web and fetch full page content as clean markdown.',
		// the icon Exa's server reports once added, so the suggestion and its card match
		iconUrl: asset('recommended-mcp/exa.png'),
		id: 'exa',
		name: 'Exa',
		url: 'https://mcp.exa.ai/mcp'
	},
	{ ...HUGGING_FACE_MCP_SERVER, id: HUGGING_FACE_RECOMMENDED_MCP_ID },
	{
		description: 'Search repositories, issues, pull requests and interact with code on GitHub.',
		iconUrlDark: asset('recommended-mcp/github-dark.png'),
		iconUrlLight: asset('recommended-mcp/github-light.png'),
		id: 'github',
		name: 'GitHub',
		needsAuthorization: true,
		url: 'https://api.githubcopilot.com/mcp'
	},
	{
		description: 'Browse up-to-date documentation and code examples for libraries and frameworks.',
		iconUrl: asset('recommended-mcp/context7.png'),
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
