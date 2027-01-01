<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Textarea } from '@ui-sdk/svelte/textarea';
	import { toast } from '@ui-sdk/svelte/toast';
	import Notice from '#lib/components/Notice.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import UnitsField from '#lib/components/UnitsField.svelte';
	import { api } from '#lib/ui/api.ts';
	import { absoluteTime, relativeTime } from '#lib/ui/history.ts';
	import { refresh } from '#lib/ui/kit.ts';
	import { mutate } from '#lib/ui/mutate.ts';
	import { aiModelText, aisleProblems, aislesSavedText, pendingText } from '#lib/ui/settings.ts';
	import type { PageProps } from './$types';
	import HouseholdSwitch from './HouseholdSwitch.svelte';
	import PicnicAccount from './PicnicAccount.svelte';

	let { data }: PageProps = $props();

	const savedText = $derived(data.aisles.text);
	let aisleText = $derived(savedText);
	const sync = $derived(data.sync);
	const problems = $derived(aisleProblems(savedText));
	const household = $derived(data.household);
	// While Picnic is off, a connected account stays here so that a user can disconnect it.
	const isPicnicShown = $derived(household.settings.supermarkets.includes('picnic') || data.picnic.state === 'connected');

	interface PantryView {
		aisles: { text: string; categories: unknown[] };
	}

	async function saveAisles() {
		await mutate(() => api<PantryView>('/api/pantry', { json: { action: 'aisles', text: aisleText } }), {
			failure: 'Couldn’t save the aisles',
			success: (view) => aislesSavedText(view.aisles.categories.length)
		});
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
		{#if data.aisles.error}
			<div class="problems">
				<Notice role="status" title="Problem in the aisle list" messages={[data.aisles.error]} />
			</div>
		{/if}
		{#if problems.length > 0}
			<div class="problems">
				<Notice role="status" title="Some lines in the saved aisle list don’t work as intended" messages={problems} />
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
		<div class="switches">
			<HouseholdSwitch
				label="Pantry subtraction"
				description="When it is on, Sous takes the pantry quantities off the shopping items from recipes and week menus. When it is off, the pantry only adds a note to each shopping item."
				on={household.settings.pantrySubtraction === 'subtract'}
				failure="Couldn’t change pantry subtraction"
				change={(isOn: boolean) => ({ action: 'set-pantry-subtraction', mode: isOn ? 'subtract' : 'show' })}
			/>
			{#each data.supermarkets as supermarket (supermarket.id)}
				<HouseholdSwitch
					label={supermarket.name}
					description={`When it is on, the shopping list has a button to fill your basket at ${supermarket.name}.`}
					on={supermarket.on}
					failure={`Couldn’t change ${supermarket.name}`}
					change={(isOn: boolean) => ({ action: 'set-supermarket', supermarket: supermarket.id, on: isOn })}
				/>
			{/each}
			<HouseholdSwitch
				label="Prefer organic"
				description="When it is on, Sous proposes organic products first. The products that you already chose stay the same."
				on={household.settings.preferOrganic}
				failure="Couldn’t change Prefer organic"
				change={(isOn: boolean) => ({ action: 'set-prefer-organic', on: isOn })}
			/>
		</div>
		{#if household.error}
			<div class="problems">
				<Notice role="status" title="Problem in the household settings" messages={[household.error]} />
			</div>
		{/if}
		{#if isPicnicShown}
			<PicnicAccount status={data.picnic} />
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
		border-radius: var(--sous-radius-panel);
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

	.switches {
		display: grid;
		gap: 1.25rem;
	}

	.problems {
		margin-top: 1rem;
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
