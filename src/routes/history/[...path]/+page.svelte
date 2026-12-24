<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Listbox, ListboxItem } from '@ui-sdk/svelte/listbox';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { createConfirmDialog } from '#lib/components/confirm-dialog.svelte.ts';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import RecipeBody from '#lib/components/RecipeBody.svelte';
	import RecipeDiff from '#lib/components/RecipeDiff.svelte';
	import type { ParsedRecipe } from '#lib/cooklang/types.ts';
	import { api, errorMessage, recipeUrl } from '#lib/ui/api.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import { lineDiff } from '#lib/ui/diff.ts';
	import { absoluteTime, relativeTime, restoreMessage, shortHash } from '#lib/ui/history.ts';
	import { navigate } from '#lib/ui/kit.ts';
	import { mutate } from '#lib/ui/mutate.ts';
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
	let isRestoring = $state(false);
	const entry = $derived(data.history.find((item) => item.hash === selected));
	const confirmRestore = createConfirmDialog();

	async function choose(hash: string | null) {
		selected = hash;
		revision = null;
		loadError = null;
		if (!hash) return;
		let result: { text: string; parsed: ParsedRecipe } | undefined;
		let message = '';
		try {
			result = await api<{ text: string; parsed: ParsedRecipe }>(`${recipeUrl(data.path, '/api/history')}?rev=${hash}`);
		} catch (error) {
			message = errorMessage(error);
		}
		if (selected !== hash) return;
		if (result) revision = { hash, ...result };
		else loadError = message;
	}

	async function restore({ hash, text }: Revision) {
		const isYes = await confirmRestore({
			title: `Restore ${data.title} to this version?`,
			description: 'The recipe’s text is replaced with this version and saved as a new change. The current text stays in the history.',
			confirmLabel: 'Yes, restore',
			agentConfirm: `Replaces the recipe ${data.title} with version ${shortHash(hash)}`
		});
		if (!isYes) return;
		isRestoring = true;
		const body = { text, message: restoreMessage(data.path, hash) };
		const save = async () => {
			try {
				return await api(recipeUrl(data.path, '/api/recipes'), { method: 'PUT', json: body });
			} finally {
				isRestoring = false;
			}
		};
		await mutate(save, {
			failure: `Couldn’t restore ${data.title}`,
			success: `Restored ${data.title} to version ${shortHash(hash)}`,
			after: () => navigate(recipeUrl(data.path))
		});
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
	<EmptyState
		title="No saved versions yet"
		description="Versions appear here once the recipe has been saved to the repository."
		icon="pot"
	/>
{:else}
	<div class="layout">
		<Listbox
			aria-label="Versions"
			value={selected}
			onValueChange={(value: string | null) => {
				inBackground(choose(value), 'Couldn’t load this version');
			}}
		>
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
				{@const version = revision}
				<header class="version-header">
					<div>
						<h2>{entry.message || 'No message'}</h2>
						<p class="hint">Version {shortHash(entry.hash)} by {entry.author}, {absoluteTime(entry.date)}</p>
					</div>
					{#if version.text === data.text}
						<p class="hint">This is the current version.</p>
					{:else}
						<Button
							data-variant="solid"
							onclick={() => {
								inBackground(restore(version), `Couldn’t restore ${data.title}`);
							}}
							disabled={isRestoring}
						>
							Restore this version
						</Button>
					{/if}
				</header>

				<h3>Changes since this version</h3>
				<RecipeDiff lines={lineDiff(version.text, data.text)} label="Changes since version {shortHash(entry.hash)}" />

				<h3>This version</h3>
				<RecipeBody recipe={version.parsed} />
			{/if}
		</section>
	</div>
{/if}

<ConfirmDialog ask={confirmRestore} />

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 20rem) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}

	@media (width <= 40rem) {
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
		padding-block: 0.375rem;
		border-inline-start: 4px solid transparent;
		border-radius: 0;
	}

	/* The gray of the chosen version is close to the page color, so a thick line marks it too, as in the nav. */
	.layout :global([data-slot='listbox-item'][aria-selected='true']) {
		border-color: currentcolor;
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
</style>
