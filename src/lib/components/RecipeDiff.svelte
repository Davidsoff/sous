<script lang="ts">
	import { diffStats, hasChanges, type DiffLine } from '../ui/diff';

	interface Props {
		lines: DiffLine[];
		label: string;
	}

	let { lines, label }: Props = $props();
	const stats = $derived(diffStats(lines));
	const signs = { same: ' ', added: '+', removed: '−' };
	const spoken = { same: '', added: 'Added: ', removed: 'Removed: ' };
</script>

{#if hasChanges(lines)}
	<p class="stats">
		<span class="added">{stats.added} {stats.added === 1 ? 'line' : 'lines'} added</span>,
		<span class="removed">{stats.removed} {stats.removed === 1 ? 'line' : 'lines'} removed</span>
	</p>
	<ol class="diff" aria-label={label}>
		{#each lines as line (`${String(line.before)}-${String(line.after)}`)}
			<li data-kind={line.kind}>
				<span class="sign" aria-hidden="true">{signs[line.kind]}</span>
				<span class="visually-hidden">{spoken[line.kind]}</span>
				<code>{line.text || ' '}</code>
			</li>
		{/each}
	</ol>
{:else}
	<p class="stats">No changes: this version has the same text as the current recipe.</p>
{/if}

<style>
	.stats {
		margin: 0 0 0.75rem;
		color: var(--ui-muted-foreground);
	}

	.diff {
		list-style: none;
		margin: 0;
		padding: 0.5rem 0;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		background: var(--sous-surface);
		overflow-x: auto;
		font-size: 0.875rem;
	}

	li {
		display: flex;
		gap: 0.5rem;
		padding: 0 0.75rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	li[data-kind='added'] {
		background: color-mix(in oklab, var(--sous-success) 14%, transparent);
	}

	li[data-kind='removed'] {
		background: color-mix(in oklab, var(--ui-destructive) 12%, transparent);
	}

	.sign {
		flex: none;
		width: 1ch;
		font-family: ui-monospace, monospace;
		color: var(--ui-muted-foreground);
	}

	.added {
		color: var(--sous-success);
	}

	.removed {
		color: var(--ui-destructive);
	}

	code {
		font-family: ui-monospace, monospace;
	}
</style>
