<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import Icon from './Icon.svelte';
	import Logo from './Logo.svelte';
	import OfflineBanner from './OfflineBanner.svelte';
	import SyncIndicator from './SyncIndicator.svelte';
	import WeekRail from './WeekRail.svelte';
	import { hidesChrome, initials, NAV_ITEMS, navCurrent, type SyncState } from '../ui/shell';
	import { provideLoadedWeeks } from '../ui/current-weeks.svelte';
	import type { CurrentWeeks } from '../ui/plan';
	import { railPlace } from '../ui/week-rail';

	interface Props {
		pathname: string;
		user: { name: string; email: string };
		sync: SyncState;
		currentWeeks: CurrentWeeks;
		today: string;
		children: Snippet;
	}

	let { pathname, user, sync, currentWeeks, today, children }: Props = $props();

	provideLoadedWeeks();

	const isBare = $derived(hidesChrome(pathname));
	const rail = $derived(railPlace(pathname));
</script>

{#if !isBare}
	<a class="skip-link" href="#main" data-print-hide>Skip to content</a>

	<header class="header" data-print-hide>
		<a class="brand" href="/"><Logo /></a>

		<nav class="nav" aria-label="Main">
			<ul>
				{#each NAV_ITEMS as item (item.href)}
					<li>
						<Button>
							{#snippet render({ props })}
								<a {...props} class="nav-link" href={item.href} aria-current={navCurrent(item, pathname)}>
									<Icon name={item.icon} />
									<span>{item.label}</span>
								</a>
							{/snippet}
						</Button>
					</li>
				{/each}
			</ul>
		</nav>

		<div class="tools">
			<SyncIndicator {sync} />
			<Button data-variant="solid">
				{#snippet render({ props })}
					<a {...props} class="new" href="/new">
						<Icon name="plus" />
						<span class="new-label">New recipe</span>
					</a>
				{/snippet}
			</Button>
			<span class="user" title={user.email}>
				<span class="avatar" aria-hidden="true">{initials(user.name)}</span>
				<span class="user-name">{user.name}</span>
			</span>
		</div>
	</header>
{/if}

<div class="body">
	{#if rail}<WeekRail {currentWeeks} {today} place={rail} />{/if}

	<main id="main" class="main" tabindex="-1" data-bare={isBare || undefined}>
		<OfflineBanner />
		{@render children()}
	</main>
</div>

<style>
	.skip-link {
		position: fixed;
		top: 0.5rem;
		inset-inline-start: 0.5rem;
		z-index: 100;
		padding: 0.5rem 1rem;
		border-radius: var(--ui-radius);
		background: var(--ui-primary);
		color: var(--ui-primary-foreground);
		font-weight: 600;
		text-decoration: none;
		translate: 0 -200%;
	}

	.skip-link:focus-visible {
		translate: 0;
	}

	.header {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 1.5rem;
		min-height: 3.75rem;
		padding-block: 0.5rem;

		/* The header lines up with the page below it. */
		padding-inline: max(var(--sous-gutter), env(safe-area-inset-left), (100% - var(--sous-page-width)) / 2 + var(--sous-gutter))
			max(var(--sous-gutter), env(safe-area-inset-right), (100% - var(--sous-page-width)) / 2 + var(--sous-gutter));
		border-bottom: 1px solid var(--ui-border);
		background: var(--ui-background);
	}

	.brand {
		--logo-size: 1.75rem;

		display: inline-flex;
		align-items: center;
		padding-block: 0.25rem;
		border-radius: var(--ui-radius);
		text-decoration: none;
	}

	.nav ul {
		display: flex;
		gap: 1.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.nav-link {
		padding: 0.25rem 0 0;
		border: 0;
		border-bottom: 4px solid transparent;
		border-radius: 0;
		background: transparent;
		color: var(--ui-muted-foreground);
		font-weight: 600;
	}

	.nav-link:hover {
		background: transparent;
		color: var(--ui-foreground);
	}

	.nav-link[aria-current] {
		border-color: currentcolor;
		color: var(--ui-foreground);
	}

	.nav-link :global(svg) {
		display: none;
	}

	.tools {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-inline-start: auto;
	}

	.user {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.avatar {
		display: inline-grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 50%;
		background: var(--ui-muted);
		color: var(--ui-foreground);
		font-size: 0.75rem;
		font-weight: 700;
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.25rem 2rem;
		max-width: var(--sous-page-width);
		margin-inline: auto;
		padding: 1.5rem max(var(--sous-gutter), env(safe-area-inset-right)) calc(2rem + var(--sous-tabbar-height))
			max(var(--sous-gutter), env(safe-area-inset-left));
	}

	.body:has(.main[data-bare]) {
		max-width: 72rem;
		padding-top: 1rem;
	}

	/* The page next to the week rail is never narrower than a page without it at 769px. */
	@media (width > 68rem) {
		.body:has(> :global(.week-rail)) {
			grid-template-columns: clamp(17rem, 21vw, 19rem) minmax(0, 1fr);
		}
	}

	:global(:root:has(#main[data-bare])) {
		--sous-tabbar-height: 0px;
	}

	.main {
		/* "Skip to content" puts the top of the page below the sticky header. */
		scroll-margin-top: 5.25rem;
	}

	.main:focus {
		outline: none;
	}

	@media (width <= 60rem) {
		/* The header is 89px high when it has two rows. */
		.main {
			scroll-margin-top: 7.0625rem;
		}

		.header {
			flex-wrap: wrap;
			row-gap: 0.25rem;
		}

		.nav {
			order: 3;
			flex-basis: 100%;
			overflow-x: auto;
		}

		.user-name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}

	@media (width <= 40rem) {
		.header {
			gap: 0.5rem;
		}

		.brand {
			--logo-size: 1.5rem;
		}

		.nav {
			position: fixed;
			inset-inline: 0;
			overflow: visible;
			bottom: 0;
			z-index: 20;
			height: var(--sous-tabbar-height);
			padding-bottom: env(safe-area-inset-bottom);
			border-top: 1px solid var(--ui-border);
			background: var(--sous-surface);
		}

		.nav ul {
			display: grid;
			grid-template-columns: repeat(6, 1fr);
			gap: 0;
			height: 100%;
		}

		.nav-link {
			flex-direction: column;
			gap: 0.125rem;
			width: 100%;
			height: 100%;
			padding: 0 0 0.25rem;
			border-top: 4px solid transparent;
			border-bottom: 0;
			font-size: 0.75rem;
		}

		.nav-link :global(svg) {
			display: block;
			width: 1.375rem;
			height: 1.375rem;
		}

		.new {
			width: calc(var(--ui-spacing) * 9);
			padding: 0;
		}

		.new-label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
</style>
