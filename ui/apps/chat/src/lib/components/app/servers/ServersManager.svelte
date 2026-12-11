<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Empty from '@ggml-org/llama-ui/ui/empty';
	import { ChevronLeft, Plus, Radio } from '@lucide/svelte';
	import { ServerCard, ServerEditor } from '#lib/components/app/servers/index.ts';
	import { ServerKind } from '#lib/enums/index.ts';
	import {
		deviceStore,
		remoteAccessStore,
		serversModelsStore,
		serversStore,
		serverStore
	} from '#lib/stores/index.ts';
	import type { Server } from '#lib/types/index.ts';
	import { fade } from 'svelte/transition';

	/** How long the list or the form takes to fade, one after the other, as the MCP servers do. */
	const VIEW_FADE_MS = 150;
	/** Back from the form to the list. */
	const BACK_LABEL = 'Servers';

	interface Props {
		class?: string;
	}

	let { class: className }: Props = $props();

	let servers = $derived(serversStore.external);
	/** Remote pairing is experimental and off by default; servers are then added by URL only. */
	let canPair = $derived(remoteAccessStore.isEnabled);
	/** Nothing to talk to: the page has no server and no server was paired. */
	let isEmpty = $derived(serverStore.localServerMissing && servers.length === 0);
	let addHint = $derived(
		canPair
			? 'Point at another llama-server, or pair one by its access code.'
			: 'Point at another llama-server by its URL.'
	);

	// the form, a level below the list: a new server, or the one being edited
	let isFormOpen = $state(false);
	let editing = $state<Server | null>(null);
	let addingKind = $state<ServerKind | undefined>(undefined);
	/** Code a pairing starts from, e.g. the one this machine's own host offers. */
	let addingCode = $state('');

	function openForm(server: Server | null, kind?: ServerKind, code?: string) {
		editing = server;
		addingKind = kind;
		addingCode = code ?? '';
		isFormOpen = true;
	}

	function reloadModels() {
		void serversModelsStore.loadAll();
	}
</script>

<!-- the list and the form share one cell, so one fades out where the other fades in -->
<div in:fade={{ duration: VIEW_FADE_MS }} class="grid h-full">
	{#if isFormOpen}
		<div
			in:fade={{ delay: VIEW_FADE_MS, duration: VIEW_FADE_MS }}
			out:fade={{ duration: VIEW_FADE_MS }}
			class="col-start-1 row-start-1 flex min-w-0 flex-col gap-4 pb-4"
		>
			<!-- in the place of the list, and kept in view while the form scrolls -->
			<Button
				class="sticky top-0 z-10 self-start backdrop-blur-md"
				onclick={() => (isFormOpen = false)}
				size="sm"
				variant="tertiary"
			>
				<ChevronLeft />

				{BACK_LABEL}
			</Button>

			<ServerEditor
				defaultCode={addingCode}
				defaultKind={addingKind}
				onClose={() => (isFormOpen = false)}
				onPaired={reloadModels}
				onSaved={reloadModels}
				server={editing}
			/>
		</div>
	{:else}
		<div
			in:fade={{ delay: VIEW_FADE_MS, duration: VIEW_FADE_MS }}
			out:fade={{ duration: VIEW_FADE_MS }}
			class={['col-start-1 row-start-1 grid min-w-0 content-start gap-4 max-md:gap-3', className]}
		>
			{@render serverList()}
		</div>
	{/if}
</div>

{#snippet serverList()}
	{#if !serverStore.localServerMissing}
		<ServerCard
			isLocal
			onPair={canPair ? (code) => openForm(null, ServerKind.REMOTE, code) : undefined}
			onToggle={(enabled) => serversStore.setLocalEnabled(enabled)}
			server={serversStore.local}
		/>
	{/if}

	{#each servers as server (server.id)}
		<ServerCard
			onConnect={() => void serversModelsStore.connectAndLoad(server.id)}
			onDelete={() => {
				serversStore.removeServer(server.id);
				reloadModels();
			}}
			onDisconnect={() => remoteAccessStore.disconnect(server.id)}
			onEdit={() => openForm(server)}
			onToggle={(enabled) => {
				serversStore.updateServer(server.id, { enabled });
				reloadModels();
			}}
			{server}
		/>
	{/each}

	{#if isEmpty}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon">
					<Radio />
				</Empty.Media>

				<Empty.Title>This page has no server of its own</Empty.Title>

				<Empty.Description>
					{#if canPair}
						Start one with <span class="font-mono">llama-server --connect</span> and paste the access
						code it prints, or point at a llama-server by its URL.
					{:else}
						Point at a llama-server by its URL.
					{/if}
				</Empty.Description>
			</Empty.Header>

			<Empty.Content>
				{#if canPair}
					<Button onclick={() => openForm(null, ServerKind.REMOTE)} size="sm">
						<Radio />

						Pair a remote server
					</Button>
				{:else}
					<Button onclick={() => openForm(null, ServerKind.URL)} size="sm">
						<Plus />

						Add new server
					</Button>
				{/if}
			</Empty.Content>
		</Empty.Root>
	{:else if deviceStore.isMobile}
		<!-- a phone adds one from a row of its own, as a sheet's other actions are -->
		<InsetList>
			<InsetListRow icon={Plus} onclick={() => openForm(null)}>Add new server</InsetListRow>
		</InsetList>
	{:else}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon">
					<Plus />
				</Empty.Media>

				<Empty.Title>Add another server</Empty.Title>

				<Empty.Description>{addHint}</Empty.Description>
			</Empty.Header>

			<Empty.Content>
				<Button onclick={() => openForm(null)} size="sm">
					<Plus />

					Add new server
				</Button>
			</Empty.Content>
		</Empty.Root>
	{/if}
{/snippet}
