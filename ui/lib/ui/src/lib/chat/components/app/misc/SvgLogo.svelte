<script lang="ts">
	interface Props {
		class?: string;
		/** The logo's SVG markup, e.g. a `?raw` import. */
		svg: string;
	}

	let { class: className = '', svg }: Props = $props();

	// the class goes on the svg itself, as on an icon component
	let markup = $derived(className ? svg.replace('<svg', `<svg class="${className}"`) : svg);
</script>

{@html markup}
