<script lang="ts">
	import { Drawer as DrawerPrimitive } from 'vaul-svelte';
	import { setDrawerParent } from './drawer-context';

	let {
		activeSnapPoint = $bindable(null),
		open = $bindable(false),
		shouldScaleBackground = true,
		...restProps
	}: DrawerPrimitive.RootProps = $props();

	setDrawerParent();
</script>

<DrawerPrimitive.Root bind:activeSnapPoint bind:open {shouldScaleBackground} {...restProps} />
