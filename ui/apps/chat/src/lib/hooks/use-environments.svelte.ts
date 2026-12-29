import {
	AGENT_MODES,
	AGENT_SERVER_ICON,
	type AgentModeUi,
	REMOTE_ENVIRONMENT_LABEL
} from '#lib/constants/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { environmentSessions } from '#lib/stores/environment-sessions.svelte.ts';
import { chatSidePanelStore, conversationsStore } from '#lib/stores/index.ts';
import { hostLabel } from '#lib/stores/remote-control.svelte.ts';
import type { Component } from 'svelte';

/** One environment as the lists show it; the app's own server has an empty base. */
export interface EnvironmentEntry {
	base: string;
	description: string;
	icon: Component;
	/** Local or External */
	kind: string;
	/** The computer's name, empty until it has answered */
	name: string;
	removable: boolean;
}

/** The app's own server is Local, or External when the page comes from another computer, e.g. on a phone. */
export function homeMode(): AgentModeUi {
	const mode = AGENT_MODES.find((entry) => entry.server)!;

	return agentServers.homeIsRemote
		? { ...mode, icon: AGENT_SERVER_ICON, label: REMOTE_ENVIRONMENT_LABEL }
		: mode;
}

export function canPickEnvironment(): boolean {
	return !conversationsStore.activeConversation && chatSidePanelStore.conversationId === undefined;
}

/** The saved environments to pick from: the app's own server first, then the ones added by pairing link. */
export function useEnvironments() {
	const localModes = $derived(agentMode.home ? [homeMode()] : []);
	const entries = $derived<EnvironmentEntry[]>([
		...localModes.map((mode) => ({
			base: '',
			description: agentServers.homeIsRemote ? hostLabel(location.host) : mode.description,
			icon: mode.icon,
			kind: mode.label,
			name: agentServers.homeName,
			removable: false
		})),
		...agentServers.environments.map((server) => ({
			base: server.base,
			description: agentServers.isShared(server.base) ? `Via ${agentServers.homeLabel} - ${hostLabel(agentServers.host(server.base))}` : hostLabel(agentServers.host(server.base)),
			icon: AGENT_SERVER_ICON,
			kind: REMOTE_ENVIRONMENT_LABEL,
			name: agentServers.label(server),
			removable: true
		}))
	]);
	const activeBase = $derived(agentServers.active?.base ?? '');

	function isCurrent(base: string) {
		return base === activeBase;
	}

	function pick(base: string) {
		if (canPickEnvironment() && !isCurrent(base))
			void conversationsStore.selectServer(base || null);
	}

	async function remove(base: string) {
		// its sessions leave with it: the chats go back to the app's own server first
		if (base === activeBase) await conversationsStore.selectServer(null);

		agentServers.remove(base);
		environmentSessions.forget(base);
	}

	return {
		get entries() {
			return entries;
		},
		isCurrent,
		pick,
		remove
	};
}
