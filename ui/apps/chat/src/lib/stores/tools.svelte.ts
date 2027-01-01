/**
 * toolsStore - Tool registry and enablement
 *
 * Owns per-tool enablement, and gathers the tools every provider of the `tools`
 * extension point offers into one tool set for the LLM and the tools UI.
 * Llama Chat's own tools come through that point too, so the store knows no
 * provider by name. Consumed by the agentic loop and the chat flows.
 */

import {
	DISABLED_TOOL_CATEGORIES_LOCALSTORAGE_KEY,
	DISABLED_TOOL_KEYS_LOCALSTORAGE_KEY,
	HOME_TILDE,
	SEARCH_CHATS_TOOL_KEY,
	TOOL_GROUP_LABELS,
	TOOLS_CALL_METHOD
} from '#lib/constants/index.ts';
import { BuiltInTool, GlobSearchType, ServerToolType, ToolSource } from '#lib/enums/index.ts';
import {
	extensions,
	type ToolGroupIdentityProps,
	type ToolProvider
} from '#lib/extensions/index.ts';
import { ToolsService } from '#lib/services/tools.service.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import type {
	OpenAIToolDefinition,
	ServerToolInfo,
	ToolEntry,
	ToolGroup
} from '#lib/types/index.ts';
import { browser } from '$app/env';
import type { Component } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';

/** Stable selection identity for a tool, shared by the disabled set and the permission store */

class ToolsStore {
	// every tool the server-side agent lists; a browser agent has none of the server's
	private _serverToolInfos: ServerToolInfo[] = $derived(
		agentMode.server ? (serverSessions.tools ?? []) : []
	);
	/**
	 * The tools the server-side agent runs, its MCP servers' in a group each: a server a provider
	 * has too (one added in the MCP settings) is listed as that provider's.
	 */
	serverAgentTools: ToolEntry[] = $derived(
		this._serverToolInfos.map((info) => {
			const name = info.mcp_server;
			const label = name ? info.display_name : undefined;

			for (const provider of name ? extensions.contributions('tools') : []) {
				const group = provider.agentGroup?.(name as string);

				if (!group) continue;

				return {
					definition: info.definition,
					key: this.getToolKey(provider.source, info.tool, group.id),
					label,
					serverId: group.id,
					serverName: group.label,
					source: provider.source
				};
			}

			return {
				definition: info.definition,
				key: this.getToolKey(ToolSource.SERVER, info.tool, info.mcp_server),
				label,
				serverId: info.mcp_server,
				serverName: info.mcp_server,
				source: ToolSource.SERVER
			};
		})
	);
	// default disabled tool categories, seeded into newly created conversations;
	// the per-conversation policy lives on the conversation row
	private _disabledToolCategories = $state(new SvelteSet<ToolSource>());
	private _disabledTools = $state(new SvelteSet<string>());

	private _serverHome = $state<{ environment: string; path: string | null }>();

	/** The home folder asked for, and the environment it is asked of: another's answer is dropped. */
	private _serverHomeRequest: { environment: string; promise: Promise<string | null> } | null =
		null;

	private _serverTools: OpenAIToolDefinition[] = $derived(
		this._serverToolInfos.map((info) => info.definition)
	);

	// server tools that resolve their paths against the working directory, as the server declares
	private cwdAwareTools: ReadonlySet<string> = $derived(
		new Set(this._serverToolInfos.filter((info) => info.uses_cwd).map((info) => info.tool))
	);

	get allToolDefinitions(): OpenAIToolDefinition[] {
		return this.allTools.map((t) => t.definition);
	}

	/** Canonical flat list of tool entries with source metadata and stable keys, deduped by key */
	get allTools(): ToolEntry[] {
		if (agentMode.server) return this.serverAgentTools;

		if (!agentMode.enabled) return [];

		const entries: ToolEntry[] = [];
		const seen = new SvelteSet<string>();
		const push = (entry: ToolEntry) => {
			if (seen.has(entry.key)) return;

			seen.add(entry.key);
			entries.push(entry);
		};

		for (const provider of this.enabledProviders) {
			for (const { definition, groupId, groupLabel } of provider.entries()) {
				const name = definition.function.name;

				push({
					definition,
					key: this.getToolKey(provider.source, name, groupId),
					serverId: groupId,
					serverName: groupLabel,
					source: provider.source
				});
			}
		}

		return entries;
	}

	get disabledToolCategories(): ReadonlySet<ToolSource> {
		return this._disabledToolCategories;
	}

	get disabledTools(): SvelteSet<string> {
		return this._disabledTools;
	}

	/** The providers switched on: the ones whose tools are offered. */
	get enabledProviders(): ToolProvider[] {
		return this.providers.filter((provider) => provider.enabled?.() ?? true);
	}

	/** Whether llama-server lists any tool, also one an extension lists in place of the core */
	get hasServerTools(): boolean {
		return this._serverTools.length > 0;
	}

	/** The tool providers of the active extensions, Llama Chat's own first. */
	get providers(): ToolProvider[] {
		if (!agentMode.enabled) return [];

		return extensions.contributions('tools');
	}

	get serverHome(): string | null {
		return this._serverHome?.environment === serverSessions.environment
			? this._serverHome.path
			: null;
	}

	/**
	 * The server tools the core lists and runs itself: every tool of the
	 * `/tools` listing but those of a type an active provider takes over.
	 */
	get serverTools(): OpenAIToolDefinition[] {
		const claimed = this.claimedServerToolNames();

		if (claimed.size === 0) return this._serverTools;

		return this._serverTools.filter((def) => !claimed.has(def.function.name));
	}

	/** Tools grouped by category for tree display, derived from the canonical entries */
	get toolGroups(): ToolGroup[] {
		const groups: ToolGroup[] = [];
		const byKey = new SvelteMap<string, ToolGroup>();

		for (const entry of this.allTools) {
			const groupKey = entry.serverId
				? this.getGroupKey(entry.source, entry.serverId)
				: entry.source;

			let group = byKey.get(groupKey);

			if (!group) {
				group = {
					key: groupKey,
					label: this.groupLabel(entry),
					serverId: entry.serverId,
					source: entry.source,
					tools: []
				};
				byKey.set(groupKey, group);
				groups.push(group);
			}

			group.tools.push(entry);
		}

		return groups;
	}

	/** The tools a turn of the server-side agent may call; undefined while every tool is on, so the server offers all. */
	enabledServerAgentTools(
		disabledTools: ReadonlySet<string> = this._disabledTools,
		disabledCategories: ReadonlySet<ToolSource> = this._disabledToolCategories
	): string[] | undefined {
		const all = this.serverAgentTools;
		const enabled = all.filter((entry) =>
			this.isEntryEnabled(entry, disabledTools, disabledCategories)
		);

		return enabled.length === all.length
			? undefined
			: enabled.map((entry) => entry.definition.function.name);
	}

	/** Enable several tools or tool groups by key, in one write */
	enableTools(keys: string[]): void {
		for (const key of keys) this._disabledTools.delete(key);

		this.persistDisabledTools();
	}

	/**
	 * Enabled tool definitions for sending to the LLM. Callers pass an
	 * explicit policy (the active conversation's, resolved with global
	 * defaults when absent); without arguments the store defaults apply.
	 * The order is the providers'. The API identifies tools by name, so a
	 * name is sent at most once.
	 */
	getEnabledToolsForLLM(
		disabledTools: ReadonlySet<string> = this._disabledTools,
		disabledCategories: ReadonlySet<ToolSource> = this._disabledToolCategories
	): OpenAIToolDefinition[] {
		const enabledNames = new SvelteSet<string>();

		for (const entry of this.allTools) {
			if (this.isEntryEnabled(entry, disabledTools, disabledCategories)) {
				enabledNames.add(entry.definition.function.name);
			}
		}

		const result: OpenAIToolDefinition[] = [];
		const seen = new SvelteSet<string>();
		const take = (def: OpenAIToolDefinition) => {
			const name = def.function.name;

			if (!enabledNames.has(name) || seen.has(name)) return;

			seen.add(name);
			result.push(def);
		};

		for (const provider of this.enabledProviders) {
			for (const entry of provider.entries()) take(entry.definition);
		}

		return result;
	}

	/** Icon URL of a tool group, when its provider has one */
	getGroupIcon(group: ToolGroup): string | null {
		if (!group.serverId) return null;

		return this.providerFor(group.source)?.groupIcon?.(group.serverId) ?? null;
	}

	/** The component a provider draws a group's name with, null for the plain label */
	getGroupIdentity(group: ToolGroup): Component<ToolGroupIdentityProps> | null {
		if (!group.serverId) return null;

		return this.providerFor(group.source)?.groupIdentity ?? null;
	}

	/**
	 * Group-scoped tool key: disabling it disables all of that group's tools.
	 * The keys are persisted, so the format must not change.
	 */
	getGroupKey(source: ToolSource, groupId: string): string {
		return `${source}:${groupId}`;
	}

	/** Permission key for a tool name, identical to the selection key */
	getPermissionKey(toolName: string): string | null {
		return this.findEntryByName(toolName)?.key ?? null;
	}

	/** Icon URL for a call of a tool, from the first provider that has one for it */
	getToolIcon(toolName: string | undefined): string | null {
		if (!toolName) return null;

		for (const provider of this.providers) {
			const icon = provider.toolIcon?.(toolName);

			if (icon) return icon;
		}

		return null;
	}

	/**
	 * Stable selection identity of a tool: `<source>:<name>`, or
	 * `<source>-<groupId>:<name>` for a tool listed under a group. The keys
	 * are persisted, so the format must not change.
	 */
	getToolKey(source: ToolSource, name: string, groupId?: string): string {
		if (source === ToolSource.BROWSER && name === BuiltInTool.BROWSER_SEARCH_CHATS && !groupId)
			return SEARCH_CHATS_TOOL_KEY;

		// Keep the stored opt-out from before the tool was renamed.
		if (source === ToolSource.SERVER && name === 'search_sessions' && !groupId)
			return 'server:search_chat';

		return groupId ? `${source}-${groupId}:${name}` : `${source}:${name}`;
	}

	/** Get the display label for the server that owns a given tool */
	getToolServerLabel(toolName: string): string {
		const entry = this.findEntryByName(toolName);

		if (!entry) return '';

		return entry.serverName || this.providerFor(entry.source)?.label || '';
	}

	/** Determine the source of a tool by its name */
	getToolSource(toolName: string): ToolSource | null {
		return this.findEntryByName(toolName)?.source ?? null;
	}

	/**
	 * Check if a working directory is worth setting: at least one server tool
	 * that reads it is both served and left enabled by the given policy
	 * (defaults to the global defaults).
	 */
	hasEnabledCwdTools(
		disabledTools: ReadonlySet<string> = this._disabledTools,
		disabledCategories: ReadonlySet<ToolSource> = this._disabledToolCategories
	): boolean {
		if (agentMode.server) {
			return this.serverAgentTools.some(
				(entry) =>
					this.cwdAwareTools.has(entry.definition.function.name) &&
					this.isEntryEnabled(entry, disabledTools, disabledCategories)
			);
		}

		if (disabledCategories.has(ToolSource.SERVER)) return false;

		return this.serverTools.some((def) => {
			const name = def.function.name;

			return (
				this.cwdAwareTools.has(name) && !disabledTools.has(this.getToolKey(ToolSource.SERVER, name))
			);
		});
	}

	hasServerTool(name: BuiltInTool): boolean {
		return this.serverTools.some((def) => def.function.name === name);
	}

	/** Whether llama-server lists tools of one `/tools` type, e.g. those of MCP servers it runs */
	hasServerToolsOfType(type: ServerToolType): boolean {
		return this._serverToolInfos.some((info) => info.type === type);
	}

	/**
	 * Load persisted disabled tools and fetch the builtin tool list.
	 * Called by initStores() after migrations have run.
	 */
	initialize(): void {
		// browser-only init: skip on SSR to avoid localStorage/fetch side effects
		if (!browser) return;

		ToolsService.setSocketToolCall(() =>
			agentMode.server
				? (tool, params, cwd) =>
						serverSessions.client.call<Record<string, unknown>>(TOOLS_CALL_METHOD, {
							cwd,
							params,
							tool
						})
				: null
		);

		// the home folder anchors the folder search, so it is asked for once the tools are listed
		$effect.root(() => {
			$effect(() => {
				const canSearch = this.hasServerTool(BuiltInTool.SERVER_FILE_GLOB_SEARCH);

				// between two environments the tools listed are still the last one's
				if (!serverSessions.connected) return;

				if (canSearch) void this.resolveServerHome();
				else this._serverHome = undefined;
			});
		});

		try {
			const stored = localStorage.getItem(DISABLED_TOOL_KEYS_LOCALSTORAGE_KEY);

			if (stored) {
				const parsed = JSON.parse(stored);

				if (Array.isArray(parsed)) {
					for (const key of parsed) {
						if (typeof key === 'string') this._disabledTools.add(key);
					}
				}
			}
		} catch (err) {
			console.error('[ToolsStore] Failed to load disabled tools from localStorage:', err);
		}

		try {
			const stored = localStorage.getItem(DISABLED_TOOL_CATEGORIES_LOCALSTORAGE_KEY);

			// nothing chosen yet: every place starts on. The computer's tools are there only when
			// llama-server runs with --agent, which is the one switch for them
			if (stored) {
				const parsed = JSON.parse(stored);

				if (Array.isArray(parsed)) {
					for (const key of parsed) {
						if (Object.values(ToolSource).includes(key)) {
							this._disabledToolCategories.add(key as ToolSource);
						}
					}
				}
			}
		} catch (err) {
			console.error('[ToolsStore] Failed to load disabled tool categories from localStorage:', err);
		}
	}

	isCategoryEnabled(source: ToolSource): boolean {
		return !this._disabledToolCategories.has(source);
	}

	isEntryEnabled(
		entry: ToolEntry,
		disabledTools: ReadonlySet<string>,
		disabledCategories: ReadonlySet<ToolSource>
	): boolean {
		if (disabledCategories.has(entry.source)) return false;

		if (disabledTools.has(entry.key)) return false;

		if (entry.serverId) {
			return !disabledTools.has(this.getGroupKey(entry.source, entry.serverId));
		}

		return true;
	}

	/** Whether a source's provider is there and switched on, e.g. MCP under Enable MCP. */
	isSourceEnabled(source: ToolSource): boolean {
		// with a server's agent the tab runs no tools, but a provider's switch still keeps its pages (the MCP servers) in reach
		const providers = agentMode.server ? extensions.contributions('tools') : this.providers;

		return providers.some(
			(provider) => provider.source === source && (provider.enabled?.() ?? true)
		);
	}

	isToolEnabled(key: string): boolean {
		return !this._disabledTools.has(key);
	}

	/** The provider of a source, the one that lists and runs its tools */
	providerFor(source: ToolSource): ToolProvider | undefined {
		// with a server's agent the tab runs no tools, but a provider still draws its groups
		const providers = agentMode.server ? extensions.contributions('tools') : this.providers;

		return providers.find((provider) => provider.source === source);
	}

	/** The server's absolute home folder, from file_glob_search's `base` (the server expands `~`); null when it cannot be asked. */
	resolveServerHome(): Promise<string | null> {
		// Shared environments use the same socket URL, but each has its own home folder.
		const environment = serverSessions.environment;

		if (this._serverHome?.environment === environment)
			return Promise.resolve(this._serverHome.path);

		if (!this.hasServerTool(BuiltInTool.SERVER_FILE_GLOB_SEARCH)) return Promise.resolve(null);

		// callers at the same time share one request, of the environment the app is on
		if (this._serverHomeRequest?.environment !== environment) {
			const request = { environment, promise: this.requestServerHome(environment) };

			this._serverHomeRequest = request;
			void request.promise.finally(() => {
				if (this._serverHomeRequest === request) this._serverHomeRequest = null;
			});
		}

		return this._serverHomeRequest.promise;
	}

	/** llama-server's tools of one `/tools` type, for the provider that takes them over */
	serverToolsOfType(type: ServerToolType): ServerToolInfo[] {
		return this._serverToolInfos.filter((info) => info.type === type);
	}

	setCategoryEnabled(source: ToolSource, enabled: boolean): void {
		if (enabled) {
			this._disabledToolCategories.delete(source);
		} else {
			this._disabledToolCategories.add(source);
		}

		this.persistDisabledToolCategories();
	}

	setToolEnabled(key: string, enabled: boolean): void {
		if (enabled) {
			this._disabledTools.delete(key);
		} else {
			this._disabledTools.add(key);
		}

		this.persistDisabledTools();
	}

	toggleCategory(source: ToolSource): void {
		this.setCategoryEnabled(source, !this.isCategoryEnabled(source));
	}

	toggleTool(key: string): void {
		this.setToolEnabled(key, !this.isToolEnabled(key));
	}

	/** Names of the server tools an active provider lists and runs in place of the core */
	private claimedServerToolNames(): ReadonlySet<string> {
		const types = new SvelteSet<ServerToolType>();

		for (const provider of this.providers) {
			if (provider.serverToolType) types.add(provider.serverToolType);
		}

		const names = new SvelteSet<string>();

		if (types.size === 0) return names;

		for (const info of this._serverToolInfos) {
			if (types.has(info.type)) names.add(info.tool);
		}

		return names;
	}

	/** First canonical entry matching a tool name, runtime tool calls resolve by name */
	private findEntryByName(toolName: string): ToolEntry | null {
		for (const entry of this.allTools) {
			if (entry.definition.function.name === toolName) return entry;
		}

		return null;
	}

	private groupLabel(entry: ToolEntry): string {
		if (entry.serverId) return entry.serverName ?? '';

		switch (entry.source) {
			case ToolSource.CUSTOM:
				return TOOL_GROUP_LABELS[ToolSource.CUSTOM];
			case ToolSource.BROWSER:
				return TOOL_GROUP_LABELS[ToolSource.BROWSER];
			default:
				return TOOL_GROUP_LABELS[ToolSource.SERVER];
		}
	}

	private persistDisabledToolCategories(): void {
		try {
			localStorage.setItem(
				DISABLED_TOOL_CATEGORIES_LOCALSTORAGE_KEY,
				JSON.stringify([...this._disabledToolCategories])
			);
		} catch {
			// ignore storage errors
		}
	}

	private persistDisabledTools(): void {
		try {
			localStorage.setItem(
				DISABLED_TOOL_KEYS_LOCALSTORAGE_KEY,
				JSON.stringify([...this._disabledTools])
			);
		} catch {
			// ignore storage errors
		}
	}

	private async requestServerHome(environment: string): Promise<string | null> {
		try {
			const res = await ToolsService.executeToolRaw(BuiltInTool.SERVER_FILE_GLOB_SEARCH, {
				limit: 1,
				max_depth: 1,
				path: HOME_TILDE,
				type: GlobSearchType.DIR
			});

			// the app moved to another environment meanwhile: this is not its home folder
			if (serverSessions.environment !== environment) return null;

			this._serverHome = { environment, path: typeof res.base === 'string' ? res.base : null };
		} catch {
			// left unresolved, so the next caller asks again; searches still work with a literal `~`
			return null;
		}

		return this._serverHome.path;
	}
}

export const toolsStore = new ToolsStore();
