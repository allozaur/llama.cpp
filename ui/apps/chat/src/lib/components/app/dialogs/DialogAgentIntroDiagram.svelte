<script lang="ts">
	import { Folder, Laptop, SquareTerminal } from '@lucide/svelte';
	import { AGENT_INTRO_TEXT as TEXT } from '#lib/constants/index.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';

	// fixed px sizes, so the link and the pill can follow the parts
	const SIZE = { height: 128, width: 320 };
	const WINDOW = { height: 100, left: 0, top: 0, width: 112 };
	const COMPUTER = { height: 66, left: 164, top: 17, width: 156 };
	/** The pill's inset from the computer's left edge, and its offset above the top edge. */
	const PILL_INSET = { left: 12, top: 10 };
	const WINDOW_NAME_GAP = 8;

	const WINDOW_MID = WINDOW.top + WINDOW.height / 2;
	const COMPUTER_MID = COMPUTER.top + COMPUTER.height / 2;
	const LINK = `M${WINDOW.left + WINDOW.width} ${WINDOW_MID} L${COMPUTER.left} ${COMPUTER_MID}`;

	const tools = [
		{ icon: Folder, label: TEXT.FILES },
		{ icon: SquareTerminal, label: TEXT.SHELL }
	];
</script>

<div
	style:height="{SIZE.height}px"
	style:width="{SIZE.width}px"
	aria-hidden="true"
	class="relative mx-auto"
>
	<svg
		class="absolute inset-0 overflow-visible"
		fill="none"
		height={SIZE.height}
		viewBox="0 0 {SIZE.width} {SIZE.height}"
		width={SIZE.width}
	>
		<path class="stroke-foreground/50" d={LINK} stroke-linecap="round" stroke-width="1.5" />
	</svg>

	<div
		style:height="{WINDOW.height}px"
		style:left="{WINDOW.left}px"
		style:top="{WINDOW.top}px"
		style:width="{WINDOW.width}px"
		class="absolute flex flex-col overflow-hidden rounded-lg bg-(--surface-lifted) elevated-control"
	>
		<span class="flex h-5 shrink-0 items-center gap-1 border-b border-foreground/5 px-2">
			{#each [0, 1, 2] as dot (dot)}
				<span class="size-1 rounded-full bg-foreground/20"></span>
			{/each}
		</span>

		<span class="flex flex-1 flex-col justify-center gap-1.5 px-2.5">
			<span class="h-2.5 w-11 self-end rounded-full bg-foreground/15"></span>

			<span class="h-1.5 w-16 rounded-full bg-foreground/10"></span>

			<span class="h-1.5 w-10 rounded-full bg-foreground/10"></span>

			<span class="flex items-center gap-1 text-muted-foreground">
				<SquareTerminal class="size-icon-xs" />

				<span class="h-1.5 w-8 rounded-full bg-foreground/20"></span>
			</span>
		</span>
	</div>

	<span
		style:left="{WINDOW.left}px"
		style:top="{WINDOW.top + WINDOW.height + WINDOW_NAME_GAP}px"
		style:width="{WINDOW.width}px"
		class="absolute text-center text-caption-sm text-muted-foreground"
	>
		{TEXT.CHAT}
	</span>

	<div
		style:height="{COMPUTER.height}px"
		style:left="{COMPUTER.left}px"
		style:top="{COMPUTER.top}px"
		style:width="{COMPUTER.width}px"
		class="absolute flex flex-col justify-end gap-2 rounded-lg bg-(--surface-lifted) p-3 elevated-control"
	>
		<span class="flex min-w-0 items-center gap-1.5 text-label-sm">
			<Laptop class="size-icon-sm shrink-0" />

			<span class="truncate">{agentServers.homeName || TEXT.THIS_COMPUTER}</span>
		</span>

		<span class="flex items-center gap-2 text-caption-sm text-muted-foreground">
			{#each tools as tool (tool.label)}
				<span class="flex items-center gap-1">
					<tool.icon class="size-icon-xs" />

					{tool.label}
				</span>
			{/each}
		</span>
	</div>

	<span
		style:left="{COMPUTER.left + PILL_INSET.left}px"
		style:top="{COMPUTER.top - PILL_INSET.top}px"
		class="absolute flex h-5 items-center gap-1.5 rounded-full bg-foreground px-2 text-caption-sm font-medium text-background"
	>
		<span class="size-1.5 rounded-full bg-fill-success"></span>

		{TEXT.AGENT}
	</span>
</div>
