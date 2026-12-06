<script module lang="ts">
	const paths = {
		recipes: 'M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 8h7M8 12h7',
		plan: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
		shopping: 'M4 10h16l-1.6 9.2a1 1 0 0 1-1 .8H6.6a1 1 0 0 1-1-.8zM9 10l3-6 3 6',
		pantry: 'M8 3h8v3H8zM7 6h10a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM5 12h14',
		import: 'M12 3v12M7 10l5 5 5-5M4 17v3h16v-3',
		settings: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4',
		plus: 'M12 5v14M5 12h14',
		check: 'M5 12l5 5L20 7',
		alert: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 8v5M12 16.5v.01',
		sync: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4',
		pot: 'M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 10h2M20 10h2M9 3v4M12 3v4M15 3v4',
		// Each dot is a stroked circle of radius 0.75, so it renders as a filled disc of radius 1.75.
		more: 'M5 11.25a.75.75 0 1 0 0 1.5.75.75 0 1 0 0-1.5zM12 11.25a.75.75 0 1 0 0 1.5.75.75 0 1 0 0-1.5zM19 11.25a.75.75 0 1 0 0 1.5.75.75 0 1 0 0-1.5z',
		timer: 'M12 7v6l3 2M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18',
		search: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM20 20l-4-4',
		'chevron-left': 'M15 6l-6 6 6 6',
		'chevron-right': 'M9 6l6 6-6 6',
		offline:
			'M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.6a10 10 0 0 1 4.3-2.5M19 12.6a10 10 0 0 0-2.8-1.9M2 8.8a15 15 0 0 1 4.4-2.7M22 8.8A15 15 0 0 0 11 5.1M12 20h.01'
	} as const;

	export type IconName = keyof typeof paths;
</script>

<script lang="ts">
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
