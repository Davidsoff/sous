<script module lang="ts">
	export type { IconName } from './icon-paths';
</script>

<script lang="ts">
	import { paths, type IconName } from './icon-paths';

	interface Props {
		name: IconName;
		class?: string;
	}

	let { name, class: className }: Props = $props();
</script>

<svg
	class={className}
	viewBox="0 0 24 24"
	width="24"
	height="24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
	data-icon={name}
>
	<path d={paths[name]} />
</svg>
