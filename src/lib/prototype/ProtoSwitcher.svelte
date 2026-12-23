<!-- PROTOTYPE (sous-69f): not part of the design. -->
<script lang="ts">
	import { page } from '$app/state';
	import { navigate } from '../ui/kit';
	import { VARIANTS, type Variant } from './days';

	let { current }: { current: Variant } = $props();
	const keys = Object.keys(VARIANTS) as Variant[];

	async function go(step: number) {
		const next = keys.at((keys.indexOf(current) + step) % keys.length) ?? 'A';
		await navigate(`${page.url.pathname}?variant=${next}`, { replace: true, reset: false });
	}

	async function onkeydown(event: KeyboardEvent) {
		const element = event.target as HTMLElement;
		if (page.url.pathname.startsWith('/cook') || element.closest('input, textarea, [contenteditable], [role]')) return;
		if (event.key === 'ArrowRight') await go(1);
		if (event.key === 'ArrowLeft') await go(-1);
	}
</script>

<svelte:window {onkeydown} />

<div class="proto-switcher" data-print-hide>
	<button type="button" aria-label="Previous variant" onclick={() => go(-1)}>‹</button>
	<span>{current} ({VARIANTS[current]})</span>
	<button type="button" aria-label="Next variant" onclick={() => go(1)}>›</button>
	<a data-slot="off" href="/?variant=off" data-sveltekit-reload>Current look</a>
</div>
