import { AGENT_APP_PATH } from '#lib/constants/app-path.constants.ts';

const AGENT_PATH_REGEX = new RegExp(`/${AGENT_APP_PATH}$`);

/** The page is the agent UI: its path ends in `/agent`. */
export function isAgentPath(path = window.location.pathname): boolean {
	return AGENT_PATH_REGEX.test(path);
}

/** A path without its `agent` part: the chat UI's root. */
export function appRootPath(path = window.location.pathname): string {
	return path.replace(AGENT_PATH_REGEX, '/');
}

/** The path of the agent UI, or with false of the chat UI, on the server this page came from. */
export function appPath(agent: boolean): string {
	const root = appRootPath(new URL('.', window.location.href).pathname);

	return agent ? `${root}${AGENT_APP_PATH}` : root;
}

/** A path on the server this page came from, from its root. */
export function rootUrl(path: string): string {
	return appPath(false) + path.replace(/^\.?\//, '');
}
