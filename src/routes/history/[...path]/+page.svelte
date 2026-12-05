<script lang="ts">
	import {
		AlertDialog,
		AlertDialogBackdrop,
		AlertDialogClose,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogTitle,
		createConfirm
	} from '@ui-sdk/svelte/alert-dialog';
	import { Button } from '@ui-sdk/svelte/button';
	import { Listbox, ListboxItem } from '@ui-sdk/svelte/listbox';
	import { toast } from '@ui-sdk/svelte/toast';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import RecipeBody from '#lib/components/RecipeBody.svelte';
	import RecipeDiff from '#lib/components/RecipeDiff.svelte';
	import type { ParsedRecipe } from '#lib/cooklang/types.ts';
	import { api, errorMessage, recipeUrl } from '#lib/ui/api.ts';
	import { lineDiff } from '#lib/ui/diff.ts';
	import { absoluteTime, relativeTime, restoreMessage, shortHash } from '#lib/ui/history.ts';
	import { navigate } from '#lib/ui/kit.ts';
	import type { PageProps } from './$types';

	interface Revision {
		hash: string;
		text: string;
		parsed: ParsedRecipe;
	}

	let { data }: PageProps = $props();

	let selected = $state<string | null>(null);
	let revision = $state<Revision | null>(null);
	let loadError = $state<string | null>(null);
	let restoring = $state(false);
	const entry = $derived(data.history.find((item) => item.hash === selected) ?? null);
	const changes = $derived(revision ? lineDiff(revision.text, data.text) : []);
	const isCurrent = $derived(revision !== null && revision.text === data.text);
	const confirmRestore = createConfirm();

	async function choose(hash: string | null) {
		selected = hash;
		revision = null;
		loadError = null;
		if (!hash) return;
		try {
			const result = await api<{ text: string; parsed: ParsedRecipe }>(`${recipeUrl(data.path, '/api/history')}?rev=${hash}`);
			if (selected === hash) revision = { hash, ...result };
		} catch (error) {
			if (selected === hash) loadError = errorMessage(error);
		}
	}

	async function restore() {
		if (!revision || !(await confirmRestore())) return;
		const { hash, text } = revision;
		restoring = true;
		try {
			await api(recipeUrl(data.path, '/api/recipes'), { method: 'PUT', json: { text, message: restoreMessage(data.path, hash) } });
		} catch (error) {
			toast.error(`Couldn’t restore ${data.title}`, { description: errorMessage(error) });
			return;
		} finally {
			restoring = false;
		}
		toast.success(`Restored ${data.title} to version ${shortHash(hash)}`);
		await navigate(recipeUrl(data.path));
	}
</script>

<PageHeader title="History of {data.title}" description="Every saved version of this recipe, newest first.">
	{#snippet actions()}
		<Button>
			{#snippet render({ props })}
				<a {...props} href={recipeUrl(data.path)}>Back to recipe</a>
			{/snippet}
		</Button>
	{/snippet}
</PageHeader>

{#if data.history.length === 0}
	<EmptyState title="No saved versions yet" description="Versions appear here once the recipe has been saved to the repository." icon="pot" />
{:else}
	<div class="layout">
		<Listbox aria-label="Versions" value={selected} onValueChange={(value) => void choose(value)}>
			{#each data.history as item, index (item.hash)}
				<ListboxItem value={item.hash}>
					<span class="message">{item.message || 'No message'}</span>
					<span class="meta">
						{item.author} · <time datetime={item.date}>{relativeTime(item.date)}</time>
						· {absoluteTime(item.date)}{index === 0 ? ' · latest' : ''}
					</span>
				</ListboxItem>
			{/each}
		</Listbox>

		<section class="version" aria-live="polite" aria-label="Selected version">
			{#if !selected}
				<p class="hint">Choose a version to see it and what has changed since.</p>
			{:else if loadError}
				<p class="error" role="alert">Couldn’t load this version: {loadError}</p>
			{:else if !revision || !entry}
				<p class="hint">Loading version…</p>
			{:else}
				<header class="version-header">
					<div>
						<h2>{entry.message || 'No message'}</h2>
						<p class="hint">Version {shortHash(entry.hash)} by {entry.author}, {absoluteTime(entry.date)}</p>
					</div>
					{#if isCurrent}
						<p class="hint">This is the current version.</p>
					{:else}
						<Button data-variant="solid" onclick={() => void restore()} disabled={restoring}>Restore this version</Button>
					{/if}
				</header>

				<h3>Changes since this version</h3>
				<RecipeDiff lines={changes} label="Changes since version {shortHash(entry.hash)}" />

				<h3>This version</h3>
				<RecipeBody recipe={revision.parsed} />
			{/if}
		</section>
	</div>
{/if}

<AlertDialog controller={confirmRestore.controller}>
	<AlertDialogBackdrop />
	<AlertDialogContent>
		<AlertDialogTitle>Restore {data.title} to this version?</AlertDialogTitle>
		<AlertDialogDescription>The recipe’s text is replaced with this version and saved as a new change. The current text stays in the history.</AlertDialogDescription>
		<div class="confirm-buttons">
			<AlertDialogClose>Cancel</AlertDialogClose>
			<AlertDialogClose value="confirm" data-agent-confirm={`Replaces the recipe ${data.title} with version ${revision ? shortHash(revision.hash) : ''}`}>
				Yes, restore
			</AlertDialogClose>
		</div>
	</AlertDialogContent>
</AlertDialog>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 20rem) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}

	@media (max-width: 40rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	.layout :global([data-slot='listbox']) {
		width: 100%;
	}

	.layout :global([data-slot='listbox-item']) {
		display: grid;
		gap: 0.125rem;
	}

	.message {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.meta,
	.hint {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.hint {
		margin: 0;
	}

	.error {
		color: var(--ui-destructive);
	}

	.version-header {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: start;
		gap: 1rem;
		margin-bottom: 1rem;
	}

	.version-header h2 {
		margin: 0;
		font-family: var(--sous-font-display);
	}

	h3 {
		margin: 1.5rem 0 0.5rem;
		font-family: var(--sous-font-display);
	}

	.confirm-buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
