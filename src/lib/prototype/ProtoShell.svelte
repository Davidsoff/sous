<!-- PROTOTYPE (sous-69f) -->
<script lang="ts">
	import '@fontsource-variable/archivo/standard.css';
	import './proto.css';
	import type { Snippet } from 'svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import Icon from '../components/Icon.svelte';
	import Logo from '../components/Logo.svelte';
	import SyncIndicator from '../components/SyncIndicator.svelte';
	import { hidesChrome, initials, NAV_ITEMS, navCurrent, type SyncState } from '../ui/shell';
	import type { Proto as Prototype } from './days';
	import PrototypeSwitcher from './ProtoSwitcher.svelte';
	import WeekRail from './WeekRail.svelte';

	interface Props {
		pathname: string;
		user: { name: string; email: string };
		sync: SyncState;
		proto: Prototype;
		children: Snippet;
	}
	let { pathname, user, sync, proto, children }: Props = $props();
	const isBare = $derived(hidesChrome(pathname));
	const hasRail = $derived(proto.variant === 'B' && !isBare && !pathname.startsWith('/plan'));
	const section = $derived(pathname === '/' ? 'library' : (pathname.split('/', 2)[1] ?? ''));
</script>

<div class="proto" data-proto={proto.variant} data-page={section} data-rail={hasRail || undefined}>
	{#if !isBare}
		<header class="p-header" data-print-hide>
			<a class="p-brand" href="/"><Logo /></a>
			<nav class="p-nav" aria-label="Main">
				<ul>
					{#each NAV_ITEMS as item (item.href)}
						<li>
							<a data-slot="nav" href={item.href} aria-current={navCurrent(item, pathname)}>
								<Icon name={item.icon} /><span>{item.label}</span>
							</a>
						</li>
					{/each}
				</ul>
			</nav>
			<div class="p-tools">
				<SyncIndicator {sync} />
				<Button data-variant="solid">
					{#snippet render({ props })}
						<a {...props} class="p-new" href="/new"><Icon name="plus" /><span>New recipe</span></a>
					{/snippet}
				</Button>
				<span class="p-user" title={user.name}>{initials(user.name)}</span>
			</div>
		</header>
	{/if}
	<div class="p-body">
		{#if hasRail}<WeekRail week={proto.week} today={proto.today} />{/if}
		<main id="main" class="p-main" tabindex="-1" data-bare={isBare || undefined}>{@render children()}</main>
	</div>
	<PrototypeSwitcher current={proto.variant} />
</div>
