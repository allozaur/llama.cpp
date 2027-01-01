<script lang="ts" module>
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import ChatMessageVisual from '#lib/components/app/chat/ChatMessages/ChatMessage/ChatMessageToolCall/ChatMessageVisual.svelte';

	const { Story } = defineMeta({
		component: ChatMessageVisual,
		parameters: { layout: 'padded' },
		title: 'Llama Chat/Chat/ChatMessages/ChatMessageVisual'
	});

	const comparison = `<style>
		td:first-child { width: 30%; color: #438ac4 }
		summary { font-weight: 600 }
	</style>
	<table>
		<tr><td>
			<svg viewBox="0 0 120 76" fill="none" stroke="currentColor" stroke-width="2">
				<rect x="14" y="6" width="92" height="56" rx="5"/>
				<path d="M14 62L4 70H116L106 62M34 22L45 33L34 44M53 44H75"/>
			</svg>
		</td><td><details open><summary>Agent host</summary>Runs tools, reads files and requests inference.</details></td></tr>
		<tr><td>
			<svg viewBox="0 0 120 76" fill="none" stroke="currentColor" stroke-width="2">
				<rect x="42" y="3" width="36" height="70" rx="6"/>
				<path d="M55 9H65M50 24H70M50 31H65M55 66H65"/>
				<rect x="48" y="47" width="24" height="10" rx="4"/>
			</svg>
		</td><td><details><summary>Paired phone</summary>Shows the same session and lets you answer questions.</details></td></tr>
	</table>`;

	const carousel = `<style>
		article { border: 1px solid color-mix(in srgb, currentColor 20%, transparent); border-radius: 16px; padding: 18px }
		h3 { margin: 0 0 8px }
	</style>
	<div class="carousel">
		<article><h3>Sub-session</h3>Open a child chat that can report back to its parent.</article>
		<article><h3>Fork</h3>Copy the conversation up to a message and continue independently.</article>
		<article><h3>Subagent</h3>Delegate a task and inspect its trace inside the current chat.</article>
	</div>`;
</script>

<Story args={{ html: comparison, title: 'Workspace devices' }} name="Illustrated table" />
<Story args={{ html: carousel, title: 'Ways to delegate' }} name="Swipeable cards" />
