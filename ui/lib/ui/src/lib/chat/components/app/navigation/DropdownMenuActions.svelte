<script lang="ts">
	import MenuActionsList from './MenuActionsList.svelte';
	import { InsetList, InsetListRow, SheetHeader } from '@ggml-org/llama-ui/app/sheets';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { KeyboardShortcutInfo } from '#lib/chat/components/app/index.ts';
	import { MenuKind } from '#lib/chat/enums/index.ts';
	import { deviceStore } from '#lib/chat/stores/index.ts';
	import type { MenuAction } from '#lib/chat/types/index.ts';
	import type { Component } from 'svelte';

	interface Props {
		triggerIcon: Component;
		triggerTooltip?: string;
		triggerClass?: string;
		/** Size of the trigger's icon, for a trigger that sits among icons of another size. */
		triggerIconClass?: string;
		actions: MenuAction[];
		align?: 'start' | 'center' | 'end';
		/** Anchors the menu to this element instead of its trigger, and keeps it a menu on a phone too, for one opened by a press-and-hold. */
		anchor?: HTMLElement | null;
		open?: boolean;
	}

	let {
		actions,
		align = 'end',
		anchor = null,
		open = $bindable(false),
		triggerClass = '',
		triggerIcon,
		triggerIconClass = 'h-3 w-3',
		triggerTooltip
	}: Props = $props();

	// a phone shows the same actions in a drawer, where a thumb reaches them and every
	// row is a touch target of its own
	let isMobile = $derived(deviceStore.isMobile && !anchor);

	const DEFAULT_TITLE = 'Actions';

	// the phone's sheet groups its rows where the menu draws a separator
	const actionGroups = $derived.by(() => {
		const groups: MenuAction[][] = [];

		for (const action of actions) {
			if (groups.length === 0 || action.separator) groups.push([action]);
			else groups[groups.length - 1].push(action);
		}

		return groups;
	});

	function runAction(action: MenuAction, event: Event) {
		open = false;

		// let the drawer close before an action that moves the focus, such as a confirm dialog
		setTimeout(() => action.onclick(event), 0);
	}
</script>

{#if isMobile}
	<button
		class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md p-0 text-label transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground focus:outline-none disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground {triggerClass}"
		data-slot="dropdown-menu-trigger"
		data-state={open ? 'open' : 'closed'}
		onclick={(event) => {
			event.stopPropagation();
			open = true;
		}}
		type="button"
	>
		{@render iconComponent(triggerIcon, triggerIconClass)}

		{#if triggerTooltip}
			<span class="sr-only">{triggerTooltip}</span>
		{/if}
	</button>

	<!-- a sheet like the form's Add and model sheets: the close key and title, then the actions
	     as inset rows, a new group at each separator -->
	<Drawer.Root bind:open>
		<Drawer.Content class="gap-0 {SHEET_CONTENT_CLASS}">
			<SheetHeader title={triggerTooltip ?? DEFAULT_TITLE} />

			<div class="flex flex-col gap-4 overflow-y-auto px-3 pb-[max(1rem,var(--safe-area-bottom))]">
				{#each actionGroups as group (group[0].label)}
					<InsetList>
						{#each group as action (action.label)}
							<InsetListRow
								class={action.variant === 'destructive' ? 'text-destructive' : undefined}
								disabled={action.disabled}
								icon={action.icon}
								onclick={(event: Event) => runAction(action, event)}
							>
								<span class="flex min-w-0 flex-1 flex-col text-left">
									{action.label}

									<!-- a phone has no hover, so the hint sits under the label -->
									{#if action.tooltip}
										<span class="text-caption text-muted-foreground">{action.tooltip}</span>
									{/if}
								</span>

								{#if action.shortcut}
									<KeyboardShortcutInfo keys={action.shortcut} variant={action.variant} />
								{/if}
							</InsetListRow>
						{/each}
					</InsetList>
				{/each}
			</div>
		</Drawer.Content>
	</Drawer.Root>
{:else}
	<DropdownMenu.Root bind:open>
		<Tooltip.Root>
			<Tooltip.Trigger>
				<!-- prevent another nested button element -->
				{#snippet child({ props })}
					<DropdownMenu.Trigger
						{...props}
						class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md p-0 text-label transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground focus:outline-none disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground {triggerClass}"
						onclick={(e) => e.stopPropagation()}
					>
						{@render iconComponent(triggerIcon, triggerIconClass)}

						{#if triggerTooltip}
							<span class="sr-only">{triggerTooltip}</span>
						{/if}
					</DropdownMenu.Trigger>
				{/snippet}
			</Tooltip.Trigger>

			{#if triggerTooltip}
				<Tooltip.Content>
					<p>{triggerTooltip}</p>
				</Tooltip.Content>
			{/if}
		</Tooltip.Root>

		<DropdownMenu.Content {align} class="z-999999 w-48" customAnchor={anchor}>
			<MenuActionsList {actions} kind={MenuKind.DROPDOWN} onClose={() => (open = false)} />
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}

{#snippet iconComponent(IconComponent: Component, className: string)}
	<IconComponent class={className} />
{/snippet}
