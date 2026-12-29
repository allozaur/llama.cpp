<script lang="ts">
	import * as Alert from '@ggml-org/llama-ui/ui/alert';
	import { AlertTriangle, Loader2, RefreshCw } from '@lucide/svelte';
	import { AGENT_STATUS_TEXT, HTTP_STATUS, ICON_CLASS_DEFAULT } from '#lib/constants/index.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { serverStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';

	// a server still starting is retried quietly at first (serverStore.isConnecting)
	let hasError = $derived(!!serverStore.error && !serverStore.isConnecting);
	let isLoadingModel = $derived(serverStore.status === HTTP_STATUS.SERVICE_UNAVAILABLE);
	let showAgentStatus = $derived(
		agentMode.server &&
			!serverSessions.connected &&
			!serverSessions.readOnly &&
			(serverSessions.failure || !serverSessions.delayingConnectionNotice)
	);
</script>

{#if hasError || isLoadingModel || showAgentStatus}
	<div class="pointer-events-auto mx-auto mb-4 max-w-3xl px-1">
		{#if hasError || isLoadingModel}
			<Alert.Root variant={isLoadingModel ? 'default' : 'destructive'}>
				{#if isLoadingModel}
					<Loader2 class="{ICON_CLASS_DEFAULT} animate-spin" />
				{:else}
					<AlertTriangle class={ICON_CLASS_DEFAULT} />
				{/if}

				<Alert.Title class="flex items-center justify-between">
					<span>{isLoadingModel ? 'Loading model' : 'Server unavailable'}</span>

					{#if !isLoadingModel}
						<button
							class="flex items-center gap-1.5 rounded-lg bg-destructive/20 px-2 py-1 text-label-sm hover:bg-destructive/30 disabled:opacity-50"
							disabled={serverStore.loading}
							onclick={() => serverStore.fetch()}
						>
							<RefreshCw class="size-icon-xs {serverStore.loading ? 'animate-spin' : ''}" />
							{serverStore.loading ? 'Retrying...' : 'Retry'}
						</button>
					{/if}
				</Alert.Title>

				{#if !isLoadingModel}
					<Alert.Description>{serverStore.error}</Alert.Description>
				{/if}
			</Alert.Root>
		{:else if serverSessions.failure}
			<Alert.Root variant="destructive">
				<AlertTriangle class={ICON_CLASS_DEFAULT} />

				<Alert.Description class="break-words"
					>{AGENT_STATUS_TEXT.UNAVAILABLE(serverSessions.failure)}</Alert.Description
				>
			</Alert.Root>
		{:else}
			<Alert.Root aria-live="polite">
				<Loader2 class="{ICON_CLASS_DEFAULT} animate-spin" />

				<Alert.Title>{AGENT_STATUS_TEXT.CONNECTING}</Alert.Title>
			</Alert.Root>
		{/if}
	</div>
{/if}
