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
		<span>{stats.added} {stats.added === 1 ? 'line' : 'lines'} added</span>,
		<span>{stats.removed} {stats.removed === 1 ? 'line' : 'lines'} removed</span>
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
		border-radius: var(--sous-radius-panel);
		background: var(--sous-surface);
		overflow-x: auto;
		font-family: ui-monospace, monospace;
		font-size: 0.875rem;
	}

	li {
		display: flex;
		gap: 0.5rem;
		padding: 0 0.75rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	/* A sign and the weight mark a change. A color always means a day, and an error is red. */
	li:not([data-kind='same']) {
		font-weight: 700;
	}

	li[data-kind='same'] {
		color: var(--ui-muted-foreground);
	}

	.sign {
		flex: none;
		width: 1ch;
	}

	/* Reset web.css's gray box: here each line is code. */
	code {
		padding: 0;
		background: none;
		font: inherit;
	}
</style>
