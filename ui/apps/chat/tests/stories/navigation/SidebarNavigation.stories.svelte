<script lang="ts" module>
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import SidebarNavigation from '#lib/components/app/navigation/SidebarNavigation/SidebarNavigation.svelte';
	import { waitFor } from 'storybook/test';

	const { Story } = defineMeta({
		component: SidebarNavigation,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/Navigation/SidebarNavigation'
	});
</script>

<script lang="ts">
	// Mock conversations for the sidebar
	const mockConversations: DatabaseSession[] = [
		{
			currNode: 'msg-1',
			cwd: '/Users/alex/projects/llama.cpp',
			id: 'conv-1',
			lastModified: Date.now() - 1000 * 60 * 5, // 5 minutes ago
			summary: 'Loading a GGUF and running a first chat with llama-server',
			title: 'Getting Started with AI'
		},
		{
			currNode: 'msg-2',
			id: 'conv-2',
			lastModified: Date.now() - 1000 * 60 * 60 * 2, // 2 hours ago
			summary: 'Fixing a flaky test that reads a fixture out of order',
			title: 'Python Programming Help',
			unread: true
		},
		{
			currNode: 'msg-3',
			id: 'conv-3',
			lastModified: Date.now() - 1000 * 60 * 60 * 24, // 1 day ago
			title: 'Creative Writing Ideas'
		},
		{
			currNode: 'msg-4',
			id: 'conv-4',
			lastModified: Date.now() - 1000 * 60 * 60 * 24 * 3, // 3 days ago
			title: 'This is a very long session title that should be truncated properly when displayed'
		},
		{
			currNode: 'msg-5',
			cwd: '/Users/alex/Documents/notes',
			id: 'conv-5',
			lastModified: Date.now() - 1000 * 60 * 60 * 24 * 7, // 1 week ago
			summary: 'Long division, explained with the remainders written out',
			title: 'Math Problem Solving'
		}
	];
</script>

<Story
	asChild
	name="Default"
	play={async () => {
		const { conversationsStore } = await import('#lib/stores/conversations/index.svelte.ts');

		waitFor(() =>
			setTimeout(() => {
				conversationsStore.conversations = mockConversations;
			}, 0)
		);
	}}
>
	<div class="flex-column h-screen w-72 bg-background">
		<SidebarNavigation />
	</div>
</Story>
