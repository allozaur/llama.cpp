<script lang="ts">
	import { DialogConfirmation } from '#lib/components/app/index.ts';
	import { AGENT_SERVER_TEXT as TEXT } from '#lib/constants/index.ts';
	import { useEnvironments } from '#lib/hooks/use-environments.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';

	const environments = useEnvironments();

	// keep the name shown while the dialog closes, after the environment is removed
	let shownName = '';

	const name = $derived.by(() => {
		const server = agentServers.environments.find((entry) => entry.base === agentServers.removing);

		if (server) shownName = agentServers.label(server);

		return shownName;
	});

	async function confirm() {
		const base = agentServers.removing;

		agentServers.removing = null;

		if (base !== null) await environments.remove(base);
	}
</script>

<DialogConfirmation
	confirmText={TEXT.REMOVE_CONFIRM}
	description={TEXT.REMOVE_DESCRIPTION(name)}
	onCancel={() => (agentServers.removing = null)}
	onConfirm={confirm}
	open={agentServers.removing !== null}
	title={TEXT.REMOVE}
	variant="destructive"
/>
