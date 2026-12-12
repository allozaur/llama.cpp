<script lang="ts">
	import ModelsManager from '@ggml-org/llama-ui/chat/components/app/models/ModelsManager/ModelsManager.svelte';
	import { APP_NAME } from '@ggml-org/llama-ui/chat/constants/index.ts';
	import { modelsStore } from '@ggml-org/llama-ui/chat/stores/index.ts';
	import { onMount } from 'svelte';

	// a direct load lands here before any chat has listed the models, and the root
	// layout fetches the router details once that list arrives. An already loaded
	// list only needs the router fetch as a sync point (a no-op outside router mode)
	onMount(() => {
		if (modelsStore.models.length > 0) {
			void modelsStore.fetchRouterModels();

			return;
		}

		modelsStore.fetch().catch((error) => console.error('Unable to load models:', error));
	});
</script>

<svelte:head>
	<title>Models - {APP_NAME}</title>
</svelte:head>

<div
	class="mx-auto flex h-dvh w-full max-w-7xl flex-col gap-6 px-4 pt-(--corner-control-top) md:px-12 md:pt-18 md:pb-18"
	data-title-in-corner-row
>
	<div class="flex items-start gap-4">
		<!-- on a phone the title shares the corner row, beside the menu key (see .status-bar-fade) -->
		<div class="flex min-w-0 flex-col gap-1 max-md:px-13">
			<h1 class="text-heading tracking-tight max-md:flex max-md:h-10 max-md:items-center">
				Models
			</h1>

			<p class="text-body-sm text-muted-foreground">
				Load, configure and remove the models this server can run.
			</p>
		</div>
	</div>

	<ModelsManager class="min-h-0" />
</div>
