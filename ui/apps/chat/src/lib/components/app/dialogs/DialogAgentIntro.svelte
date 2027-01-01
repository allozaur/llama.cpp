<!-- shown once, on the first open after pairing; Add environment explains other computers -->
<script lang="ts">
	import DialogAgentIntroDiagram from './DialogAgentIntroDiagram.svelte';
	import * as AlertDialog from '@ggml-org/llama-ui/ui/alert-dialog';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { AGENT_INTRO_TEXT as TEXT } from '#lib/constants/index.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
</script>

<AlertDialog.Root
	onOpenChange={(open) => {
		if (!open) agentMode.dismissIntro();
	}}
	open={agentMode.introPending && agentPairing.checked && !agentPairing.required}
>
	<AlertDialog.Content class="gap-0 p-2 sm:max-w-md">
		<div class="rounded-lg bg-muted/60 py-6">
			<DialogAgentIntroDiagram />
		</div>

		<div class="flex flex-col gap-6 px-3 pt-7 pb-3 sm:px-6 sm:pb-6">
			<AlertDialog.Header class="gap-2.5 text-center sm:text-center">
				<AlertDialog.Title class="text-heading tracking-tight">{TEXT.TITLE}</AlertDialog.Title>

				<AlertDialog.Description class="text-body-sm text-balance">
					{agentServers.isRemoteClient
						? TEXT.LEAD_REMOTE(agentServers.activeHostName)
						: TEXT.LEAD}
				</AlertDialog.Description>
			</AlertDialog.Header>

			<div class="flex flex-col gap-4">
				<Button class="w-full" onclick={() => agentMode.dismissIntro()} size="lg">
					{TEXT.CONTINUE}
				</Button>

				<p class="text-center text-caption text-balance text-muted-foreground">{TEXT.NOTE}</p>
			</div>
		</div>
	</AlertDialog.Content>
</AlertDialog.Root>
