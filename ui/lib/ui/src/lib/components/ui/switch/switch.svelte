<script lang="ts">
	import { cn, type WithoutChildrenOrChild } from '../utils.js';
	import { Switch as SwitchPrimitive } from 'bits-ui';

	let {
		checked = $bindable(false),
		class: className,
		ref = $bindable(null),
		size = 'sm',
		...restProps
	}: WithoutChildrenOrChild<SwitchPrimitive.RootProps> & {
		/** `sm` sits in dense rows and menus, `md` in a settings row, `lg` is sized for a finger. */
		size?: 'sm' | 'md' | 'lg';
	} = $props();
</script>

<SwitchPrimitive.Root
	bind:checked
	bind:ref
	class={cn(
		'peer group/switch inline-flex h-4.5 w-9 px-[1.5px] data-[size=md]:px-0.5 data-[size=lg]:px-0.75 data-[size=md]:h-5.5 data-[size=md]:w-11 data-[size=lg]:h-7 data-[size=lg]:w-14 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-(--surface-muted) shadow-(--elevation-inset) transition-all outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-(--action-primary)',
		className
	)}
	data-size={size}
	data-slot="switch"
	{...restProps}
>
	<SwitchPrimitive.Thumb
		class={cn(
			'pointer-events-none block h-3.25 w-4.75 group-data-[size=md]/switch:h-4 group-data-[size=md]/switch:w-5.75 group-data-[size=lg]/switch:h-5 group-data-[size=lg]/switch:w-7.5 rounded-full bg-(--surface-lifted) shadow-(--elevation-control) ring-0 transition-transform data-[state=checked]:translate-x-3 group-data-[size=md]/switch:data-[state=checked]:translate-x-3.75 group-data-[size=lg]/switch:data-[state=checked]:translate-x-4.5 data-[state=checked]:bg-(--switch-thumb-on) data-[state=unchecked]:translate-x-0'
		)}
		data-slot="switch-thumb"
	/>
</SwitchPrimitive.Root>
