<script lang="ts">
	import { CloudOff } from '@lucide/svelte';
	import { ENVIRONMENT_UNREACHABLE_NOTICE } from '#lib/constants/index.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
</script>

{#if agentMode.server && serverSessions.readOnly}
	<div
		aria-live="polite"
		class="pointer-events-auto mx-auto mt-2 mb-2 flex max-w-3xl items-center gap-2 rounded-md border border-border bg-muted/60 px-3 py-1.5 text-body-sm text-muted-foreground"
		role="status"
	>
		<CloudOff class="size-icon-sm shrink-0" />

		<span>{ENVIRONMENT_UNREACHABLE_NOTICE(agentServers.nameOf(serverSessions.environment))}</span>
	</div>
{/if}
