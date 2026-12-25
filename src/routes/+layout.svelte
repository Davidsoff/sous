<script lang="ts">
	import '@ui-sdk/core/web.css';
	import '@fontsource-variable/archivo/standard.css';
	import '../app.css';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import AppShell from '#lib/components/AppShell.svelte';
	import ToastHost from '#lib/components/ToastHost.svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<AppShell pathname={page.url.pathname} user={data.user} sync={data.sync} currentWeeks={data.currentWeeks} today={data.today}>
	{@render children()}
</AppShell>
<ToastHost />
