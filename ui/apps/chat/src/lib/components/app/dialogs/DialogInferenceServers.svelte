<script lang="ts">
	import * as AlertDialog from '@ggml-org/llama-ui/ui/alert-dialog';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Pencil, Plus, Server, Trash2 } from '@lucide/svelte';
	import { agentInference, type InferenceServer } from '#lib/stores/agent-inference.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { modelsStore } from '#lib/stores/models/index.svelte.ts';
	import { untrack } from 'svelte';

	let { initialUrl }: { initialUrl: string } = $props();
	let editing = $state<InferenceServer>();
	let adding = $state(
		untrack(() => !!initialUrl || (!agentInference.servers.length && !agentInference.error))
	);
	let removing = $state('');
	let name = $state('');
	let url = $state(untrack(() => initialUrl));
	let key = $state('');
	let clearKey = $state(false);
	let error = $state('');
	let busy = $state(false);
	const changed = $derived(!!editing && editing.url !== url.trim());
	const hasKey = $derived(editing?.has_key && !changed);

	function close() {
		if (!busy) agentInference.dialog = null;
	}

	function edit(server?: InferenceServer) {
		editing = server;
		adding = true;
		removing = error = key = '';
		clearKey = false;
		name = server?.name ?? '';
		url = server?.url ?? '';
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();

		if (busy) return;

		error = '';
		const id = name.trim();
		const address = URL.parse(url.trim());

		if (
			!address ||
			!['https:', 'http:'].includes(address.protocol) ||
			address.username ||
			address.password ||
			address.search ||
			address.hash
		) {
			error = 'Enter an HTTP or HTTPS base URL without credentials, query or fragment.';

			return;
		}

		if (!editing && agentInference.servers.some((server) => server.name === id)) {
			error = 'Choose a different name or edit the existing server.';

			return;
		}

		busy = true;
		try {
			await agentInference.save(id, url.trim(), clearKey ? '' : key.trim() || undefined);
			key = '';
			clearKey = false;
			const failure = agentInference.errors.get(id);

			if (failure) {
				editing = agentInference.servers.find((entry) => entry.name === id);
				error = 'Provider saved, but models could not be loaded. ' + failure;

				return;
			}

			agentInference.dialog = null;
		} catch (cause) {
			error = String(cause);
		} finally {
			busy = false;
		}
	}

	async function remove(name: string) {
		busy = true;
		try {
			await agentInference.remove(name);

			if (modelsStore.selectedModelName?.startsWith(name + '::')) modelsStore.clearSelection();

			removing = '';
		} catch (cause) {
			error = String(cause);
		} finally {
			busy = false;
		}
	}
</script>

<AlertDialog.Root
	onOpenChange={(open) => {
		if (!open) close();
	}}
	open
>
	<AlertDialog.Content class="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-md">
		<AlertDialog.Header>
			<AlertDialog.Title
				>{editing ? 'Edit provider' : adding ? 'Add provider' : 'Providers'}</AlertDialog.Title
			>

			<AlertDialog.Description>
				{agentServers.activeHostName} connects to these servers directly. The agent stores the API key
				on that computer.
			</AlertDialog.Description>
		</AlertDialog.Header>

		{#if adding}
			<form class="grid gap-3" onsubmit={save}>
				<label class="grid gap-1.5 text-body-sm">
					Name
					<Input
						bind:value={name}
						autocomplete="off"
						disabled={busy || !!editing}
						pattern="[a-zA-Z0-9_\-]+"
						placeholder="studio"
						required
						title="Letters, digits, underscores and hyphens"
					/>
				</label>

				<label class="grid gap-1.5 text-body-sm">
					Base URL
					<Input
						bind:value={url}
						autocomplete="off"
						disabled={busy}
						placeholder="https://example.com/v1"
						required
						type="url"
					/>

					<span class="text-caption text-muted-foreground"
						>Include the OpenAI-compatible API path, usually /v1.</span
					>
				</label>

				<label class="grid gap-1.5 text-body-sm">
					API key (optional)
					<Input
						bind:value={key}
						autocomplete="new-password"
						disabled={busy || clearKey}
						placeholder={hasKey ? 'Leave blank to keep the saved key' : 'API key'}
						type="password"
					/>
				</label>

				{#if hasKey}
					<label class="flex items-center gap-2 text-body-sm"
						><input bind:checked={clearKey} disabled={busy} type="checkbox" />Remove saved key</label
					>
				{:else if changed && editing?.has_key}
					<p class="text-caption text-muted-foreground">Changing the URL clears the saved key.</p>
				{/if}

				<AlertDialog.Footer>
					<AlertDialog.Cancel disabled={busy} type="button">Cancel</AlertDialog.Cancel>

					<Button disabled={busy || !name.trim() || !url.trim()} type="submit"
						>{busy ? 'Checking models...' : 'Save provider'}</Button
					>
				</AlertDialog.Footer>
			</form>
		{:else}
			<div class="grid gap-2">
				{#each agentInference.servers as server (server.name)}
					{@const checking = agentInference.isLoading(server.name)}
					{@const failure = agentInference.errors.get(server.name)}
					{@const listing = agentInference.listings.get(server.name)}
					<div class="grid min-w-0 gap-2 rounded-lg bg-muted p-3">
						<div class="flex min-w-0 items-center gap-2">
							<Server class="size-icon-sm shrink-0 text-muted-foreground" />

							<div class="min-w-0 flex-1">
								<p class="truncate text-body-sm">{server.name}</p>

								<p class="truncate text-caption text-muted-foreground" title={server.url}>
									{server.url}
								</p>
							</div>

							{#if removing === server.name}
								<Button disabled={busy} onclick={() => (removing = '')} size="xs" variant="ghost"
									>Cancel</Button
								>

								<Button
									class="text-fg-danger"
									disabled={busy}
									onclick={() => remove(server.name)}
									size="xs"
									variant="ghost">Remove</Button
								>
							{:else}
								<Button
									aria-label={'Edit ' + server.name}
									disabled={busy}
									onclick={() => edit(server)}
									size="xs"
									variant="ghost"><Pencil class="size-icon-sm" /></Button
								>

								<Button
									aria-label={'Remove ' + server.name}
									disabled={busy}
									onclick={() => (removing = server.name)}
									size="xs"
									variant="ghost"><Trash2 class="size-icon-sm" /></Button
								>
							{/if}
						</div>

						<div class="flex items-center justify-between gap-2">
							<span class="text-caption text-muted-foreground" role="status">
								{#if checking}
									Checking connection...
								{:else if failure}
									<span class="text-fg-danger">Connection failed</span>
								{:else if listing}
									Connected ({listing.data.length} {listing.data.length === 1 ? 'model' : 'models'})
								{:else}
									Not checked
								{/if}
							</span>

							<Button
								aria-label={'Test connection to ' + server.name}
								disabled={busy || checking}
								onclick={() => agentInference.load(server.name, true)}
								size="xs"
								variant="secondary">Test connection</Button
							>
						</div>

						{#if failure}
							<p class="text-caption text-fg-danger wrap-anywhere">{failure}</p>
						{/if}
					</div>
				{/each}
			</div>

			<AlertDialog.Footer>
				<Button disabled={busy} onclick={() => edit()} variant="secondary"
					><Plus class="size-icon-sm" />Add provider</Button
				>

				<AlertDialog.Cancel disabled={busy}>Done</AlertDialog.Cancel>
			</AlertDialog.Footer>
		{/if}

		{#if agentInference.error}
			<Button onclick={() => agentInference.refresh()} variant="secondary">Retry</Button>
		{/if}

		{#if error || agentInference.error}
			<p class="text-body-sm text-fg-danger" role="alert">{error || agentInference.error}</p>
		{/if}
	</AlertDialog.Content>
</AlertDialog.Root>
