<script lang="ts">
	import DialogAgentServerAddDiagram from './DialogAgentServerAddDiagram.svelte';
	import DialogInferenceServers from './DialogInferenceServers.svelte';
	import * as AlertDialog from '@ggml-org/llama-ui/ui/alert-dialog';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { ActionIconCopyToClipboard } from '#lib/components/app/index.ts';
	import {
		AGENT_ADD_CONNECTED_MS,
		AGENT_ADD_KINDS,
		AGENT_PAIR_HASH,
		AGENT_PAIRING_DIALOG_TEXT,
		AGENT_SERVER_TEXT as TEXT
	} from '#lib/constants/index.ts';
	import { AgentAddKindId, AgentAddLinkState } from '#lib/enums/index.ts';
	import { agentInference } from '#lib/stores/agent-inference.svelte.ts';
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

	const selectedKind = $derived(AGENT_ADD_KINDS.find((kind) => kind.id === linkKind));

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

		if (linkKind === AgentAddKindId.MODELS) {
			agentInference.dialog = link.trim();
			handleOpenChange(false);

			return;
		}

		busy = true;
		error = '';
		linkState = AgentAddLinkState.CONNECTING;
		try {
			const server = await agentServers.pair(link.trim());

			await conversationsStore.selectServer(server.base);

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
	<AlertDialog.Content class="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-md">
		<AlertDialog.Header>
			<AlertDialog.Title>{TEXT.ADD_TITLE}</AlertDialog.Title>

			<AlertDialog.Description>{TEXT.ADD_DESCRIPTION}</AlertDialog.Description>
		</AlertDialog.Header>

		<div class="flex items-center justify-between rounded-lg bg-muted py-1 pr-1 pl-3">
			<code class="text-body-sm text-foreground">{AGENT_PAIRING_DIALOG_TEXT.COMMAND}</code>

			<ActionIconCopyToClipboard
				ariaLabel="Copy command"
				text={AGENT_PAIRING_DIALOG_TEXT.COMMAND}
			/>
		</div>

		<p class="text-body-sm text-muted-foreground">
			Or open <strong class="font-medium text-foreground">Settings &gt; Remote Control</strong> in
			Agent.app on the other computer. Enable Remote Access, choose
			<strong class="font-medium text-foreground">Pair a device &gt; Computer</strong> and copy the link.
		</p>

		<form class="flex flex-col gap-3" onsubmit={connect}>
			<Input
				bind:value={link}
				aria-label={TEXT.LINK_LABEL}
				autocomplete="off"
				autofocus
				oninput={handleInput}
				placeholder={TEXT.LINK_PLACEHOLDER}
			/>

			{#if selectedKind}
				<div
					aria-label={selectedKind.label}
					class="grid gap-2 rounded-lg bg-muted/60 p-3"
					role="status"
				>
					<DialogAgentServerAddDiagram active kind={selectedKind} state={linkState} />

					<span class="text-caption text-muted-foreground">{selectedKind.description}</span>
				</div>
			{:else}
				<p class="text-caption text-muted-foreground">
					Paste the full pairing link here, or the server address for models only.
				</p>
			{/if}

			{#if error}
				<p class="text-destructive" role="alert">{error}</p>
			{/if}

			<AlertDialog.Footer>
				<AlertDialog.Cancel disabled={busy} type="button">{TEXT.CANCEL}</AlertDialog.Cancel>

				<Button disabled={busy || !link.trim()} type="submit"
					>{linkKind === AgentAddKindId.MODELS ? 'Continue' : TEXT.ADD_SUBMIT}</Button
				>
			</AlertDialog.Footer>
		</form>
	</AlertDialog.Content>
</AlertDialog.Root>

{#if agentInference.dialog !== null}
	<DialogInferenceServers initialUrl={agentInference.dialog} />
{/if}
