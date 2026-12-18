<script lang="ts">
	import DialogAgentServerAddDiagram from './DialogAgentServerAddDiagram.svelte';
	import * as AlertDialog from '@ggml-org/llama-ui/ui/alert-dialog';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import {
		AGENT_ADD_CONNECTED_MS,
		AGENT_ADD_KINDS,
		AGENT_PAIR_HASH,
		AGENT_SERVER_TEXT as TEXT
	} from '#lib/constants/index.ts';
	import { AgentAddKindId, AgentAddLinkState } from '#lib/enums/index.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { conversationsStore } from '#lib/stores/index.ts';

	let link = $state('');
	let error = $state('');
	let busy = $state(false);
	let linkState = $state(AgentAddLinkState.IDLE);

	// a pairing link adds a computer to work on, a plain address only its models
	let linkKind = $derived(
		!link.trim()
			? null
			: link.includes(AGENT_PAIR_HASH)
				? AgentAddKindId.COMPUTER
				: AgentAddKindId.MODELS
	);

	function handleOpenChange(open: boolean) {
		// do not close while a link is made: the result needs an open dialog
		if (!open && busy) return;

		agentServers.adding = open;

		if (!open) {
			link = error = '';
			linkState = AgentAddLinkState.IDLE;
		}
	}

	function handleInput() {
		error = '';
		linkState = AgentAddLinkState.IDLE;
	}

	async function connect(event: SubmitEvent) {
		event.preventDefault();

		if (!link.trim() || busy) return;

		busy = true;
		error = '';
		linkState = AgentAddLinkState.CONNECTING;
		try {
			const server = await agentServers.pair(link.trim());

			// a paired server becomes the environment; one added by address only lists its models
			if (server.token) await conversationsStore.selectServer(server.base);

			// show the connected state before the dialog closes
			linkState = AgentAddLinkState.CONNECTED;
			await new Promise((done) => setTimeout(done, AGENT_ADD_CONNECTED_MS));

			busy = false;
			handleOpenChange(false);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
			linkState = AgentAddLinkState.FAILED;
		} finally {
			busy = false;
		}
	}
</script>

<AlertDialog.Root onOpenChange={handleOpenChange} open={agentServers.adding}>
	<AlertDialog.Content class="gap-0 p-2 sm:max-w-xl">
		<ul class="grid gap-2 rounded-lg bg-muted/60 p-2 sm:grid-cols-2">
			{#each AGENT_ADD_KINDS as kind (kind.id)}
				{@const active = linkKind === kind.id}

				<li
					class={[
						'flex flex-col gap-2.5 rounded-md p-2 transition-opacity duration-300',
						linkKind && !active && 'opacity-40'
					]}
				>
					<DialogAgentServerAddDiagram
						{active}
						{kind}
						state={active ? linkState : AgentAddLinkState.IDLE}
					/>

					<div class="flex flex-col gap-0.5">
						<span class="text-label-sm">{kind.label}</span>

						<span class="text-caption text-muted-foreground">{kind.description}</span>
					</div>
				</li>
			{/each}
		</ul>

		<div class="flex flex-col gap-4 px-3 pt-6 pb-3 sm:px-6 sm:pb-6">
			<AlertDialog.Header>
				<AlertDialog.Title>{TEXT.ADD_TITLE}</AlertDialog.Title>

				<AlertDialog.Description>{TEXT.ADD_DESCRIPTION}</AlertDialog.Description>
			</AlertDialog.Header>

			<form class="flex flex-col gap-3" onsubmit={connect}>
				<Input
					bind:value={link}
					aria-label={TEXT.LINK_LABEL}
					autocomplete="off"
					autofocus
					oninput={handleInput}
					placeholder={TEXT.LINK_PLACEHOLDER}
				/>

				{#if error}
					<p class="text-destructive" role="alert">{error}</p>
				{/if}

				<AlertDialog.Footer>
					<AlertDialog.Cancel disabled={busy} type="button">{TEXT.CANCEL}</AlertDialog.Cancel>

					<Button disabled={busy || !link.trim()} type="submit">{TEXT.ADD_SUBMIT}</Button>
				</AlertDialog.Footer>
			</form>
		</div>
	</AlertDialog.Content>
</AlertDialog.Root>
