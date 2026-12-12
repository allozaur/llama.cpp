// direct imports, not via the barrel, to avoid circular deps
import { conversationsStore } from './conversations/index.svelte';
import { groupsStore } from './groups.svelte';
import { harnessStore } from './harness.svelte';
import { harnessSessionsStore } from './harness-sessions.svelte';
import { permissionsStore } from './permissions.svelte';
import { promptsStore } from './prompts.svelte';
import { sessionSyncStore } from './session-sync.svelte';
import { settingsStore } from './settings/index.svelte';
import { tabsStore } from './tabs.svelte';
import { toolsStore } from './tools.svelte';
import { versionStore } from './version.svelte';
import { BUILT_IN_EXTENSIONS } from '#lib/chat/extensions/builtin.ts';
import { extensions } from '#lib/chat/extensions/index.ts';
import { MigrationService } from '#lib/chat/services/migration.service.ts';
import { chatSidePanelStore } from '#lib/chat/stores/chat-side-panel.svelte.ts';
import { validateApiKey } from '#lib/chat/utils/api-key-validation.ts';
import { browser } from '$app/env';

let startup: Promise<void> | null = null;

/** Ask the browser not to evict conversations and settings under storage pressure, best effort. */
async function requestPersistentStorage(): Promise<void> {
	try {
		if (!navigator.storage?.persist || (await navigator.storage.persisted())) return;

		await navigator.storage.persist();
	} catch {
		// unsupported or denied, storage stays best-effort
	}
}

export function initStores(): Promise<void> {
	if (!browser) return Promise.resolve();

	startup ??= (async () => {
		await MigrationService.runAllMigrations();

		void requestPersistentStorage();

		settingsStore.initialize();
		// where llama-server keeps the settings in ui.json, they come from there
		void settingsStore.syncWithFile();
		permissionsStore.initialize();
		// before the tools store: its first listing names the agent
		harnessStore.initialize();
		toolsStore.initialize();

		// extensions start once the settings they read are in place, without holding the app back:
		// what they contribute shows up as it lands, and a flow waits for it. A hot update of this
		// module (in development) runs it again while the registry keeps what it knew: those stay
		for (const manifest of BUILT_IN_EXTENSIONS) {
			if (!extensions.isRegistered(manifest.id)) extensions.register(manifest);
		}

		void extensions.activateAll();

		void versionStore.initialize();
		void groupsStore.initialize();
		void promptsStore.initialize();

		// the full conversation list loads in the background; once it is back,
		// prune persisted tabs against the conversations that still exist
		// a deleted session's side panel layout goes with it
		conversationsStore.onConversationsDeleted((ids) => chatSidePanelStore.forget(ids));

		void conversationsStore.initialize().then(() => {
			tabsStore.init(conversationsStore.conversations.map((c) => c.id));
			// with --ui-storage, the sessions on disk and the ones here come into step
			void sessionSyncStore.start();
			// with a coding agent, its sessions are listed too, those started outside the app among them
			void listHarnessSessions();
			window.addEventListener('focus', () => void listHarnessSessions());
		});
	})();

	return startup;
}

async function listHarnessSessions(): Promise<void> {
	if (await harnessSessionsStore.refresh()) await conversationsStore.loadConversations();
}

/** Load shared by the app's pages: start the stores, then check the API key. */
export async function loadAppRoute(fetch: typeof globalThis.fetch): Promise<void> {
	// loads run before the root layout script, so the stored API key reaches
	// the probe only once the settings store has read localStorage
	await initStores();
	await validateApiKey(fetch);
}
