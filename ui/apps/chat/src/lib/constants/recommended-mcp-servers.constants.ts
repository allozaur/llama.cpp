import {
	HUGGING_FACE_MCP_URL,
	HUGGING_FACE_RECOMMENDED_MCP_ID
} from './huggingface-account.constants.ts';
import type { RecommendedMCPServer } from '#lib/types/index.ts';
import { asset } from '$app/paths';

// Suggested MCP servers shown as opt-in cards in the "Add MCP server" dialog.
// Rendering these cards never reaches the upstream domain - favicons come
// from local bundles in static/recommended-mcp/ and the URL is only used
// after the user clicks Add.
export const RECOMMENDED_MCP_SERVERS: RecommendedMCPServer[] = [
	{
		description: 'Search the web and fetch full page content as clean markdown.',
		iconUrl: asset('recommended-mcp/exa.ico'),
		id: 'exa',
		name: 'Exa',
		url: 'https://mcp.exa.ai/mcp'
	},
	{
		description: 'Search and browse AI models, datasets, spaces, and docs on the Hugging Face Hub.',
		iconUrl: asset('recommended-mcp/huggingface.ico'),
		id: HUGGING_FACE_RECOMMENDED_MCP_ID,
		name: 'Hugging Face',
		url: HUGGING_FACE_MCP_URL
	},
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
