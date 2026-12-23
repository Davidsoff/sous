<script lang="ts">
	import '@ui-sdk/core/web.css';
	import '../app.css';
	import { page } from '$app/state';
	import { OverlayHost } from '@ui-sdk/svelte/overlays';
	import favicon from '#lib/assets/favicon.svg';
	import AppShell from '#lib/components/AppShell.svelte';
	import ProtoShell from '#lib/prototype/ProtoShell.svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{#if data.proto}
	<ProtoShell pathname={page.url.pathname} user={data.user} sync={data.sync} proto={data.proto}>
		{@render children()}
	</ProtoShell>
{:else}
	<AppShell pathname={page.url.pathname} user={data.user} sync={data.sync}>
		{@render children()}
	</AppShell>
{/if}
<OverlayHost />
