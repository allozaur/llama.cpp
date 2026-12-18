import { MODEL_SERVER_SEPARATOR, MODEL_SERVER_TEXT } from '#lib/constants/index.ts';
import { serverUrl } from '#lib/utils/server-config.ts';

/** An added server's model is named `<server id>::<model>`; the name is split only where a request leaves for that server. */

type ServerBaseResolver = (serverId: string) => string | undefined;

let baseOf: ServerBaseResolver = () => undefined;

/** Registered once by the store of added servers, so this module imports no store. */
export function setModelServerResolver(resolver: ServerBaseResolver): void {
	baseOf = resolver;
}

/** A short id for a server, made from its address: the same in every browser. */
export function serverIdOf(base: string): string {
	let hash = 0x811c9dc5;

	for (let i = 0; i < base.length; i++) {
		hash = Math.imul(hash ^ base.charCodeAt(i), 0x01000193);
	}

	return (hash >>> 0).toString(36);
}

export function qualifyModel(serverId: string, model: string): string {
	return serverId ? `${serverId}${MODEL_SERVER_SEPARATOR}${model}` : model;
}

/** The id of the server a model name carries; empty for a model of the app's own server. */
export function modelServerId(name: string | null | undefined): string {
	const at = name?.indexOf(MODEL_SERVER_SEPARATOR) ?? -1;

	return at > 0 ? name!.slice(0, at) : '';
}

/** The model as its own server names it. */
export function bareModel<T extends string | null | undefined>(name: T): T | string {
	const at = name?.indexOf(MODEL_SERVER_SEPARATOR) ?? -1;

	return at > 0 ? name!.slice(at + MODEL_SERVER_SEPARATOR.length) : name;
}

/** The address of the server that has the model; empty for the app's own, or one no longer added. */
export function modelServerBase(name: string | null | undefined): string {
	const id = modelServerId(name);

	return id ? (baseOf(id) ?? '') : '';
}

/** An API path (`/props`, `./props`) on the model's server; throws for a server no longer added, so the app's own server never gets its request. */
export function modelUrl(path: string, name?: string | null): string {
	const base = modelServerBase(name);

	if (!base && modelServerId(name)) throw new Error(MODEL_SERVER_TEXT.UNKNOWN_SERVER);

	return base ? `${base}/${path.replace(/^\.?\//, '')}` : serverUrl(path);
}
