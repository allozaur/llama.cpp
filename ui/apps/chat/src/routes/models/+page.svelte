<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Server } from '@lucide/svelte';
	import ModelsManager from '#lib/components/app/models/ModelsManager/ModelsManager.svelte';
	import { APP_NAME } from '#lib/constants/index.ts';
	import { modelsStore, uiStore } from '#lib/stores/index.ts';
	import { onMount } from 'svelte';

	// a direct load lands here before any chat has listed the models, and the root
	// layout fetches the router details once that list arrives. An already loaded
	// list only needs the router fetch as a sync point (a no-op outside router mode)
	onMount(() => {
		if (modelsStore.models.length > 0) void modelsStore.fetchRouterModels();
		else modelsStore.fetch().catch((error) => console.error('Unable to load models:', error));
	});
</script>

<svelte:head>
	<title>Models - {APP_NAME}</title>
</svelte:head>

<div
	class="mx-auto flex h-dvh w-full max-w-7xl flex-col gap-6 px-4 pt-(--corner-control-top) md:px-12 md:pt-18 md:pb-18"
	data-title-in-corner-row
>
	<!-- on a phone the title row shares the corner row, beside the menu key (see .status-bar-fade) -->
	<div class="flex items-start gap-4 max-md:pl-13">
		<div class="flex min-w-0 flex-col gap-1">
			<h1 class="text-heading tracking-tight max-md:flex max-md:h-10 max-md:items-center">
				Models
			</h1>

			<p class="text-body-sm text-muted-foreground">
				Load, configure and remove the models your servers can run.
			</p>
		</div>

		<!-- Hugging Face is searched from the list's own search, so servers are the one action here,
		     opening the Servers dialog; on a phone, its icon alone, so the subtitle keeps the width -->
		<Button
			aria-label="Manage Servers"
			class="ml-auto shrink-0 gap-1.5 max-md:size-10 max-md:px-0"
			onclick={() => uiStore.openServers()}
			size="sm"
			variant="secondary"
		>
			<Server class="size-icon-md" />

			<span class="max-md:sr-only">Manage Servers</span>
		</Button>
	</div>

	<ModelsManager class="min-h-0" />
</div>
