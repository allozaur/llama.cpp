import { AGENT_APP_PATH } from '../src/lib/constants/app-path.constants.ts';
import type { Connect, Plugin } from 'vite';

const AGENT_ROOT = `/${AGENT_APP_PATH}`;

/** Serves the agent UI at `/agent` as llama-server does: the same page, with `/agent/` sent to it. */
function serveAgentUi(): Connect.NextHandleFunction {
	return (req, res, next) => {
		const [path, query = ''] = (req.url ?? '').split(/(?=\?)/);

		if (path === `${AGENT_ROOT}/`) {
			res.writeHead(301, { Location: `${AGENT_ROOT}${query}` });
			res.end();

			return;
		}

		if (path === AGENT_ROOT) {
			req.url = `/${query}`;
			req.originalUrl = req.url;
		}

		next();
	};
}

export function agentPathPlugin(): Plugin {
	return {
		configurePreviewServer(server) {
			server.middlewares.use(serveAgentUi());
		},
		configureServer(server) {
			server.middlewares.use(serveAgentUi());
		},
		enforce: 'pre',
		name: 'llama-agent-path'
	};
}
