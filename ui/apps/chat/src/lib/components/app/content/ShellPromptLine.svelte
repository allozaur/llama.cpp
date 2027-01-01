<script lang="ts">
	import { LOCAL_SERVER_LABEL, REMOTE_ENVIRONMENT_LABEL } from '#lib/constants/index.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { conversationsStore, toolsStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { abbreviateHome } from '#lib/utils/index.ts';

	interface Props {
		command: string;
		cwd?: string;
		/** The command highlighted as bash, rendered instead of the plain text */
		highlightedHtml?: string;
		/** A blinking block after the command, while it is still being written */
		cursor?: boolean;
		/** Keep it on one line, cutting the command short, instead of wrapping it */
		singleLine?: boolean;
	}

	let { command, cursor = false, cwd, highlightedHtml, singleLine = false }: Props = $props();

	const environment = $derived(
		conversationsStore.activeConversation?.environment ??
			(agentMode.server ? serverSessions.environment : undefined)
	);
	const home = $derived(
		environment === undefined || environment === serverSessions.environment
			? toolsStore.serverHome
			: null
	);
	const kind = $derived(
		environment || agentServers.homeIsRemote ? REMOTE_ENVIRONMENT_LABEL : LOCAL_SERVER_LABEL
	);
	const host = $derived.by(() => {
		if (environment === undefined) return '';

		if (!environment) return agentServers.homeName || agentServers.homeLabel;

		const server = agentServers.environments.find((entry) => entry.base === environment);

		return server ? agentServers.label(server) : REMOTE_ENVIRONMENT_LABEL;
	});
	// Only use a conventional account home, never a project folder, for the prompt prefix.
	const user = $derived(
		home?.match(/^(?:\/home|\/Users|[A-Za-z]:[\\/]Users)[\\/]([^\\/]+)[\\/]?$/)?.[1]
	);
	const identity = $derived(user ? `${user}@${host}` : host);
	const cwdLabel = $derived(cwd ? abbreviateHome(cwd, home) : '');
</script>

<span class={['shell-prompt-line font-mono', singleLine && 'flex min-w-0 items-baseline']}>
	{#if host}
		<span
			class={['shell-host', singleLine && 'max-w-[35%] shrink-0 truncate']}
			title={kind + ' - ' + identity}>{singleLine ? host : identity}</span
		>
	{/if}

	{#if cwd}
		<span class={['shell-cwd', singleLine && 'max-w-[30%] shrink-0 truncate']} title={cwd}
			>{cwdLabel}</span
		>
	{/if}

	<span class="shell-dollar shrink-0">$</span>

	<span class={['shell-command', singleLine ? 'min-w-0 truncate' : 'wrap']} title={command}>
		{#if highlightedHtml}
			{@html highlightedHtml}
		{:else}
			{command}
		{/if}
	</span>

	{#if cursor}
		<span class="shell-cursor"></span>
	{/if}
</span>

<style>
	.shell-prompt-line {
		--shell-prompt-gap: 0.4rem;
		--shell-dollar-opacity: 0.55;
	}

	.shell-host,
	.shell-cwd,
	.shell-dollar {
		color: var(--fg-muted);
		margin-right: var(--shell-prompt-gap);
	}

	.shell-dollar {
		opacity: var(--shell-dollar-opacity);
	}

	.shell-command.wrap {
		white-space: pre-wrap;
		word-break: break-word;
	}

	.shell-cursor {
		display: inline-block;
		width: 0.5em;
		height: 1.05em;
		margin-left: 0.15rem;
		vertical-align: text-bottom;
		background: var(--fg-default);
		animation: shell-cursor-blink 1.1s steps(1) infinite;
	}

	@keyframes shell-cursor-blink {
		50% {
			opacity: 0;
		}
	}
</style>
