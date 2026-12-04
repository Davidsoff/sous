<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import Icon, { type IconName } from './Icon.svelte';
	import { syncIndicator, type SyncState, type SyncTone } from '../ui/shell';

	interface Props {
		sync: SyncState;
	}

	let { sync }: Props = $props();

	const status = $derived(syncIndicator(sync));
	const icons: Record<SyncTone, IconName> = { error: 'alert', busy: 'sync', pending: 'sync', done: 'check' };
</script>

{#if status}
	<Button>
		{#snippet render({ props })}
			<a {...props} class="sync" href="/settings" data-tone={status.tone} title={status.detail ?? undefined}>
				<Icon name={icons[status.tone]} />
				<span class="text">{status.text}</span>
			</a>
		{/snippet}
	</Button>
{/if}

<style>
	.sync {
		height: auto;
		min-height: calc(var(--ui-spacing) * 8);
		padding-inline: calc(var(--ui-spacing) * 2.5);
		border-color: transparent;
		background: transparent;
		color: var(--ui-muted-foreground);
		font-weight: 500;
	}

	.sync:hover {
		background: var(--ui-muted);
	}

	.sync[data-tone='error'] {
		border-color: var(--ui-destructive);
		color: var(--ui-destructive);
	}

	.sync[data-tone='pending'],
	.sync[data-tone='busy'] {
		color: var(--sous-warning);
	}

	.sync[data-tone='done'] {
		color: var(--sous-success);
	}

	@media (max-width: 40rem) {
		.sync {
			width: calc(var(--ui-spacing) * 9);
			padding: 0;
		}

		.text {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
</style>
