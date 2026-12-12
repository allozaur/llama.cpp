<script lang="ts">
	import { Folder, FolderTree, List, Plus } from '@lucide/svelte';
	import { RouterService } from '#lib/chat/services/router.service.ts';
	import { conversationsStore } from '#lib/chat/stores/index.ts';
	import { formatRelativeTime, lastPathSegment } from '#lib/chat/utils/index.ts';
	import { goto } from '#lib/chat/utils/navigation.ts';

	interface RecentSession {
		id: string;
		name: string;
		/** The working folder: its last segment to show, the whole path to start a chat in. */
		folder: string;
		cwd: string | null;
		lastModified: number;
	}

	type Variant = 'list' | 'projects';

	const LIST_COUNT = 4;
	const PROJECT_COUNT = 3;
	const PROJECT_SESSION_COUNT = 2;
	const NO_FOLDER = 'No folder';

	let variant = $state<Variant>('list');

	let sessions = $derived(
		conversationsStore.conversations
			.filter((conversation) => !conversation.archived)
			.toSorted((a, b) => b.lastModified - a.lastModified)
			.map(
				(conversation): RecentSession => ({
					cwd: conversation.cwd ?? null,
					folder: conversation.cwd ? lastPathSegment(conversation.cwd) : NO_FOLDER,
					id: conversation.id,
					lastModified: conversation.lastModified,
					name: conversation.name
				})
			)
	);

	let projects = $derived(
		[...Map.groupBy(sessions, (session) => session.cwd ?? '')]
			.slice(0, PROJECT_COUNT)
			.map(([cwd, items]) => ({
				cwd: cwd || null,
				folder: items[0].folder,
				items: items.slice(0, PROJECT_SESSION_COUNT)
			}))
	);

	function open(session: RecentSession) {
		void goto(RouterService.chat(session.id));
	}

	/** Sets the folder for the chat about to start, as picking it under the form does. */
	function startIn(cwd: string) {
		void conversationsStore.preferences.setCwd(cwd);
	}

	const VIEW_CLASS = 'col-start-1 row-start-1 min-w-0';
	const rowClass =
		'group/row flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-foreground/10';
</script>

{#snippet folderTag(folder: string)}
	<span class="flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
		<Folder class="size-3.5" />

		{folder}
	</span>
{/snippet}

{#if sessions.length > 0}
	<div class="group/recents mt-8 w-full pb-2 text-left">
		<!-- both views share one cell, the one not shown still holding its place, so the area is
		     as tall as the taller of them and switching moves nothing around it -->
		<div class="grid">
			<div class={[VIEW_CLASS, variant !== 'list' && 'invisible']} inert={variant !== 'list'}>
				<p class="mb-1 px-3 text-caption text-muted-foreground">Pick up where you left off</p>

				<ul>
					{#each sessions.slice(0, LIST_COUNT) as session (session.id)}
						<li>
							<button class={rowClass} onclick={() => open(session)} type="button">
								<span class="min-w-0 flex-1">
									<span class="block truncate text-body-sm">{session.name}</span>
								</span>

								{@render folderTag(session.folder)}

								<span
									class="w-24 shrink-0 text-right text-caption text-muted-foreground tabular-nums"
								>
									{formatRelativeTime(session.lastModified)}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			</div>

			<div
				class={[VIEW_CLASS, variant !== 'projects' && 'invisible']}
				inert={variant !== 'projects'}
			>
				<div class="grid grid-cols-3 gap-x-4">
					{#each projects as project (project.cwd)}
						<section class="min-w-0">
							<header class="mb-1 flex items-center justify-between px-3">
								<span class="flex min-w-0 items-center gap-1.5 text-label">
									<Folder class="size-3.5 shrink-0 text-muted-foreground" />

									<span class="truncate">{project.folder}</span>
								</span>

								{#if project.cwd}
									<button
										class="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-caption text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
										onclick={() => project.cwd && startIn(project.cwd)}
										type="button"
									>
										<Plus class="size-3" />

										New
									</button>
								{/if}
							</header>

							<ul>
								{#each project.items as session (session.id)}
									<li>
										<button
											class={[rowClass, 'flex-col items-start! gap-0!']}
											onclick={() => open(session)}
											type="button"
										>
											<span class="block w-full truncate text-body-sm">{session.name}</span>

											<span class="text-caption text-muted-foreground">
												{formatRelativeTime(session.lastModified)}
											</span>
										</button>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</div>
			</div>
		</div>

		<!-- shown while the pointer is over the sessions, or the keyboard is in the switch -->
		<div
			class="mt-3 flex items-center justify-center gap-1 text-caption text-muted-foreground opacity-0 transition-opacity duration-200 group-hover/recents:opacity-100 focus-within:opacity-100"
		>
			{#each [['list', 'List', List], ['projects', 'By project', FolderTree]] as const as [value, label, Icon] (value)}
				<button
					aria-pressed={variant === value}
					class={[
						'flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors hover:text-foreground',
						variant === value && 'bg-foreground/10 text-foreground'
					]}
					onclick={() => (variant = value)}
					type="button"
				>
					<Icon class="size-3.5" />

					{label}
				</button>
			{/each}
		</div>
	</div>
{/if}
