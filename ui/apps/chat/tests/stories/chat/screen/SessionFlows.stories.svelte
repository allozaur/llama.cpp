<script lang="ts" module>
	import { sessionRoute, setupSession } from './sessions.fixtures';
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import ChatScreen from '#lib/components/app/chat/ChatScreen/ChatScreen.svelte';
	import SidebarNavigation from '#lib/components/app/navigation/SidebarNavigation/SidebarNavigation.svelte';
	import { expect, waitFor, within } from 'storybook/test';

	const { Story } = defineMeta({
		component: ChatScreen,
		parameters: { layout: 'fullscreen' },
		title: 'Llama Chat/Chat/Session flows'
	});
	function visible(text: string) {
		return async ({ canvasElement }: { canvasElement: HTMLElement }) => {
			const screen = within(canvasElement.querySelector('[role="main"]') as HTMLElement);
			const item = await screen.findByText(text, { exact: false });

			await waitFor(() => expect(item).toBeVisible());
		};
	}
</script>

{#snippet workspace()}
	<div class="flex h-dvh overflow-hidden bg-background">
		<div class="hidden shrink-0 md:block"><SidebarNavigation /></div>

		<div class="min-w-0 flex-1"><ChatScreen /></div>
	</div>
{/snippet}
<Story
	asChild
	beforeEach={setupSession('manual')}
	name="Manual sub-session"
	parameters={sessionRoute('manual')}
	play={async (context) => {
		await visible('Started a sub-session')(context);
		await expect(
			context.canvasElement.querySelector('.chat-message-assistant .info')
		).toHaveTextContent('Qwen3');
	}}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('delegated')}
	name="Delegated task"
	parameters={sessionRoute('delegated')}
	play={async (context) => {
		await visible('Reviewing filter colors')(context);

		const chat = within(context.canvasElement.querySelector('[role="main"]') as HTMLElement);

		await expect(chat.getByRole('button', { name: 'Stop generation' })).toBeVisible();
		await visible('Started a sub-session')(context);
		await expect(context.canvasElement.querySelector('.chat-message-assistant .info')).toBeNull();
		await expect(context.canvasElement.querySelector('.agent-trace')).not.toHaveTextContent(
			'create_subsession'
		);
	}}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('handoff')}
	name="Child handoff"
	parameters={sessionRoute('handoff')}
	play={async (context) => {
		await visible('Started from')(context);
		await expect(context.canvas.queryByText('Move to top level')).not.toBeInTheDocument();
	}}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('alert')}
	name="Child needs input"
	parameters={sessionRoute('alert')}
	play={visible('Open the contrast review')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('report')}
	name="Report to parent"
	parameters={sessionRoute('report')}
	play={visible('View report')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('fork')}
	name="Independent fork"
	parameters={sessionRoute('fork')}
	play={visible('Explore a monochrome alternative.')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('hidden')}
	name="Hidden subagent"
	parameters={sessionRoute('hidden')}
	play={visible('Ran explore subagent')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('promoted')}
	name="Promoted subagent"
	parameters={sessionRoute('promoted')}
	play={visible('Ran explore subagent')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('pending')}
	name="Questions pending"
	parameters={sessionRoute('pending')}
	play={visible('Which theme should I check first?')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('answered')}
	name="Answers and skips"
	parameters={sessionRoute('answered')}
	play={visible('Skipped')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('suggestion')}
	name="Suggested task"
	parameters={sessionRoute('suggestion')}
	play={visible('Suggested task')}>{@render workspace()}</Story
>
<Story
	asChild
	beforeEach={setupSession('tree')}
	name="Sidebar tree"
	parameters={sessionRoute('tree')}
	play={async ({ canvas, canvasElement }) => {
		await expect(await canvas.findByText('Locate filter styles')).toBeVisible();
		await expect(canvas.getByText('Fork of Review the filter bar')).toBeVisible();
		await expect(canvas.getByText('Check keyboard navigation')).toBeVisible();

		const lines = canvasElement.querySelectorAll('.session-branch-line.pointer-events-none');

		await expect(lines).toHaveLength(2);
		const [first, second] = Array.from(lines, (line) => line.getBoundingClientRect());

		await expect(first.x).toBe(second.x);
		await expect(first.bottom).toBe(second.top);
		const last = canvas.getByText('Check keyboard navigation').closest('[data-conversation-row]');
		const elbow = last
			?.querySelector('a[aria-label="Go to parent session"] > span')
			?.getBoundingClientRect();

		await expect(elbow?.x).toBe(first.x);
		await expect(elbow?.top).toBe(second.bottom);
	}}
>
	<div style:--sidebar-reveal-ease="1" class="h-dvh bg-background">
		<SidebarNavigation isRevealed />
	</div>
</Story>
