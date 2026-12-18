<script lang="ts">
	import * as AlertDialog from '@ggml-org/llama-ui/ui/alert-dialog';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { AGENT_PAIRING_DIALOG_TEXT as TEXT, AGENT_SERVER_TEXT } from '#lib/constants/index.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { conversationsStore } from '#lib/stores/index.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { appPath } from '#lib/utils/app-path.ts';

	let code = $state('');
	let busy = $state(false);

	async function pair(event: SubmitEvent) {
		event.preventDefault();

		if (!code.trim() || busy) return;

		busy = true;
		try {
			if (await agentPairing.redeem(code)) {
				code = '';
				await serverSessions.client.connect();

				if (agentPairing.required && !agentServers.active) agentPairing.error = TEXT.ALLOW_COOKIES;
			}
		} finally {
			busy = false;
		}
	}
</script>

<AlertDialog.Root open={agentMode.server && agentPairing.required}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{TEXT.TITLE(
					agentServers.active ? agentServers.label(agentServers.active) : TEXT.TITLE_FALLBACK
				)}
			</AlertDialog.Title>

			<AlertDialog.Description>
				{#if agentPairing.restarted}{TEXT.RESTARTED}{/if}

				{TEXT.RUN} <code>{TEXT.COMMAND}</code>
				{TEXT.HOW_TO}
				{agentPairing.paired ? TEXT.PAIRED_HINT : TEXT.STANDALONE_HINT}
			</AlertDialog.Description>
		</AlertDialog.Header>

		<form class="flex flex-col gap-3" onsubmit={pair}>
			<Input
				bind:value={code}
				aria-label={TEXT.CODE_LABEL}
				autocomplete="off"
				placeholder={TEXT.CODE_PLACEHOLDER}
			/>

			{#if agentPairing.error}
				<p class="text-destructive" role="alert">{agentPairing.error}</p>
			{/if}

			<AlertDialog.Footer>
				<!-- the way out: a remote environment goes back to this computer, this computer goes to Chat mode -->
				{#if agentServers.active}
					<Button
						onclick={() => void conversationsStore.selectServer(null)}
						type="button"
						variant="outline">{AGENT_SERVER_TEXT.BACK_TO_LOCAL}</Button
					>
				{:else}
					<Button href={appPath(false)} variant="outline">{TEXT.USE_CHAT_MODE}</Button>
				{/if}

				<Button disabled={busy || !code.trim()} type="submit">{TEXT.PAIR}</Button>
			</AlertDialog.Footer>
		</form>
	</AlertDialog.Content>
</AlertDialog.Root>
