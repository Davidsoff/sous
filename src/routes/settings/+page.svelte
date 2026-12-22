<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Switch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { Textarea } from '@ui-sdk/svelte/textarea';
	import { toast } from '@ui-sdk/svelte/toast';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import UnitsField from '#lib/components/UnitsField.svelte';
	import { api } from '#lib/ui/api.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import { absoluteTime, relativeTime } from '#lib/ui/history.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { mutate } from '#lib/ui/mutate.ts';
	import { aiModelText, aisleProblems, aislesSavedText, pendingText } from '#lib/ui/settings.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const savedText = $derived(data.aisles.text);
	let aisleText = $derived(savedText);
	const sync = $derived(data.sync);
	const problems = $derived(aisleProblems(savedText));
	const household = $derived(data.household);
	const isSavedSubtract = $derived(household.settings.pantrySubtraction === 'subtract');
	let isSubtract = $derived(isSavedSubtract);

	interface PantryView {
		aisles: { text: string; categories: unknown[] };
	}

	async function saveAisles() {
		await mutate(() => api<PantryView>('/api/pantry', { json: { action: 'aisles', text: aisleText } }), {
			failure: 'Couldn’t save the aisles',
			success: (view) => aislesSavedText(view.aisles.categories.length)
		});
	}

	async function setPantrySubtraction(isOn: boolean) {
		const isSaved = await mutate(
			() => api('/api/settings', { json: { action: 'set-pantry-subtraction', mode: isOn ? 'subtract' : 'show' } }),
			{ failure: 'Couldn’t change pantry subtraction', success: `Pantry subtraction is ${isOn ? 'on' : 'off'}` }
		);
		if (!isSaved) isSubtract = isSavedSubtract;
	}

	async function syncNow() {
		await mutate(() => api<typeof data.sync>('/api/sync', { method: 'POST' }), {
			failure: 'Couldn’t sync',
			after: (status) => {
				if (status.lastError) toast.error('Sync failed', { description: status.lastError });
				else toast.success('Synced');
				return refresh();
			}
		});
	}
</script>

<PageHeader title="Settings" description="Aisles, household settings, sync and details about this Sous." />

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
		{#if problems.length > 0}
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

	<section aria-labelledby="household-heading">
		<h2 id="household-heading">For the whole household</h2>
		<p class="help">
			These settings apply to everyone in the household, on every device. Sous saves them to config/sous.toml in the recipe repository.
		</p>
		<Field class="switch-field">
			<div>
				<FieldLabel>Pantry subtraction</FieldLabel>
				<FieldDescription>
					When it is on, Sous takes the pantry quantities off the shopping items from recipes and week menus. When it is off, the pantry
					only adds a note to each shopping item.
				</FieldDescription>
			</div>
			<Switch
				bind:checked={isSubtract}
				onCheckedChange={(isOn) => {
					inBackground(setPantrySubtraction(isOn), 'Couldn’t change pantry subtraction');
				}}
			>
				<SwitchThumb />
			</Switch>
		</Field>
		{#if household.error}
			<p class="notice" role="status" aria-label="Problem in the household settings">{household.error}</p>
		{/if}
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
				<dd>{pendingText(sync.pendingChanges, sync.remote)}</dd>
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
				<dd>{pendingText(sync.pendingChanges, sync.remote)}</dd>
			</dl>
		{/if}
	</section>

	<section aria-labelledby="preferences-heading">
		<h2 id="preferences-heading">Preferences</h2>
		<UnitsField label="Default units" description="Recipes open in these units on this browser." />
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

	@media (width <= 40rem) {
		dl {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.25rem;
		}

		dd + dt {
			margin-top: 0.5rem;
		}
	}
</style>
