<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/svelte/segmented-control';
	import { Textarea } from '@ui-sdk/svelte/textarea';
	import { toast } from '@ui-sdk/svelte/toast';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import type { UnitSystem } from '#lib/cooklang/types.ts';
	import { api, errorMessage } from '#lib/ui/api.ts';
	import { absoluteTime, relativeTime } from '#lib/ui/history.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { loadUnitSystem, saveUnitSystem, unitSystemFrom } from '#lib/ui/recipe-page.ts';
	import { aiModelText, aisleProblems, aislesSavedText, pendingText } from '#lib/ui/settings.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const storage = () => globalThis.localStorage;
	let aisleText = $derived(data.aisles.text);
	let savedText = $derived(data.aisles.text);
	let sync = $derived(data.sync);
	let units = $state<UnitSystem>('original');
	const problems = $derived(aisleProblems(savedText));

	onMount(() => {
		units = loadUnitSystem(storage);
	});

	function chooseUnits(value: string | null) {
		units = unitSystemFrom(value);
		if (!saveUnitSystem(storage, units)) toast.error('This browser won’t keep preferences, so the choice lasts until you reload.');
	}

	interface PantryView {
		aisles: { text: string; categories: unknown[] };
	}

	async function saveAisles() {
		try {
			const view = await api<PantryView>('/api/pantry', { json: { action: 'aisles', text: aisleText } });
			savedText = view.aisles.text;
			aisleText = view.aisles.text;
			toast.success(aislesSavedText(view.aisles.categories.length));
		} catch (error) {
			toast.error('Couldn’t save the aisles', { description: errorMessage(error) });
			return;
		}
		await refresh();
	}

	async function syncNow() {
		try {
			sync = await api<typeof data.sync>('/api/sync', { method: 'POST' });
		} catch (error) {
			toast.error('Couldn’t sync', { description: errorMessage(error) });
			return;
		}
		if (sync.lastError) toast.error('Sync failed', { description: sync.lastError });
		else toast.success('Synced');
		await refresh();
	}
</script>

<PageHeader title="Settings" description="Aisles, sync and details about this Sous." />

<div class="sections">
	<section aria-labelledby="aisles-heading">
		<h2 id="aisles-heading">Aisles</h2>
		<p class="help">
			Shopping lists are sorted by these aisles. Write an aisle as <code>[Produce]</code>, then one ingredient per line below it. Put other
			names for the same ingredient on that line, separated by <code>|</code>, like <code>scallion|spring onion</code>.
		</p>
		<Field class="aisle-field">
			<FieldLabel>Aisle list</FieldLabel>
			<Textarea bind:value={aisleText} rows={14} spellcheck={false} />
			<FieldDescription>Saved to config/aisle.conf in the recipe repository.</FieldDescription>
		</Field>
		{#if problems.length}
			<div class="notice" role="status" aria-label="Problems in the aisle list">
				<p>Some lines in the saved aisle list don’t work as intended:</p>
				<ul>
					{#each problems as problem (problem)}
						<li>{problem}</li>
					{/each}
				</ul>
			</div>
		{/if}
		<div class="actions">
			<Button data-variant="solid" onclick={saveAisles} pendingAnnouncement="Saving">Save aisles</Button>
		</div>
	</section>

	<section aria-labelledby="sync-heading">
		<h2 id="sync-heading">Sync</h2>
		{#if sync.remote}
			<dl>
				<dt>Last sync</dt>
				<dd>
					{#if sync.lastSync}
						<time datetime={sync.lastSync} title={absoluteTime(sync.lastSync)}>{relativeTime(sync.lastSync)}</time>
					{:else}
						Not yet
					{/if}
				</dd>
				<dt>Pending changes</dt>
				<dd>{pendingText(sync.pendingChanges)}</dd>
				<dt>Last error</dt>
				<dd class:error={sync.lastError !== null}>{sync.lastError ?? 'None'}</dd>
			</dl>
			<div class="actions">
				<Button onclick={syncNow} disabled={sync.syncing} pendingAnnouncement="Syncing">Sync now</Button>
			</div>
		{:else}
			<p>
				No remote is set, so changes are only committed to the repository on this server. Set GIT_REMOTE_URL to sync with another
				repository.
			</p>
			<dl>
				<dt>Pending changes</dt>
				<dd>{pendingText(sync.pendingChanges)}</dd>
			</dl>
		{/if}
	</section>

	<section aria-labelledby="preferences-heading">
		<h2 id="preferences-heading">Preferences</h2>
		<Field>
			<FieldLabel>Default units</FieldLabel>
			<SegmentedControl value={units} onValueChange={chooseUnits}>
				<SegmentedControlIndicator />
				<SegmentedControlItem value="original">Original</SegmentedControlItem>
				<SegmentedControlItem value="metric">Metric</SegmentedControlItem>
				<SegmentedControlItem value="imperial">Imperial</SegmentedControlItem>
			</SegmentedControl>
			<FieldDescription>Recipes open in these units on this browser.</FieldDescription>
		</Field>
	</section>

	<section aria-labelledby="about-heading">
		<h2 id="about-heading">About</h2>
		<dl>
			<dt>Signed in as</dt>
			<dd>{data.user.name} ({data.user.email})</dd>
			<dt>AI import</dt>
			<dd>{aiModelText(data.aiModel)}</dd>
			<dt>Recipes</dt>
			<dd>{data.recipeCount}</dd>
			<dt>Version</dt>
			<dd>Sous {data.version}</dd>
		</dl>
	</section>
</div>

<style>
	.sections {
		display: grid;
		gap: 2rem;
		max-width: 48rem;
	}

	section {
		padding: 1.25rem;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		background: var(--sous-surface);
	}

	h2 {
		margin: 0 0 0.75rem;
		font-family: var(--sous-font-display);
	}

	.help {
		margin: 0 0 1rem;
		color: var(--ui-muted-foreground);
	}

	section :global(.aisle-field textarea) {
		font-family: ui-monospace, monospace;
	}

	.notice {
		margin-top: 1rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--ui-border);
		border-radius: var(--ui-radius);
		color: var(--sous-warning);
	}

	.notice p {
		margin: 0 0 0.5rem;
	}

	.notice ul {
		margin: 0;
		padding-inline-start: 1.25rem;
	}

	.actions {
		display: flex;
		justify-content: flex-end;
		margin-top: 1rem;
	}

	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 0.5rem 1.5rem;
		margin: 0;
	}

	dt {
		font-weight: 600;
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	dd.error {
		color: var(--ui-destructive);
	}

	@media (max-width: 40rem) {
		dl {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.25rem;
		}

		dd + dt {
			margin-top: 0.5rem;
		}
	}
</style>
