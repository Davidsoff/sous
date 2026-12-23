<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/svelte/menu';
	import { toast } from '@ui-sdk/svelte/toast';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { createConfirmDialog } from '#lib/components/confirm-dialog.svelte.ts';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import RecipeBody from '#lib/components/RecipeBody.svelte';
	import RecipeImage from '#lib/components/RecipeImage.svelte';
	import RecipeMeta from '#lib/components/RecipeMeta.svelte';
	import ServingsInput from '#lib/components/ServingsInput.svelte';
	import UnitsField from '#lib/components/UnitsField.svelte';
	import type { UnitSystem } from '#lib/cooklang/types.ts';
	import { api, errorMessage, recipeUrl } from '#lib/ui/api.ts';
	import { inBackground } from '#lib/ui/background.ts';
	import { navigate } from '#lib/ui/kit.ts';
	import { cookUrl } from '#lib/ui/links.ts';
	import { mutate } from '#lib/ui/mutate.ts';
	import { copyText, shareLink, shoppingBody } from '#lib/ui/recipe-page.ts';
	import { servingsFactor } from '#lib/ui/recipe-view.ts';
	import PlanDialog from './PlanDialog.svelte';
	import { plannedOn } from '#lib/prototype/days.ts';
	import DayTag from '#lib/prototype/DayTag.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const title = $derived(data.summary.title);
	const path = $derived(data.path);
	const base = $derived(data.parsed.meta.servings);
	const linked = $derived(data.servings);
	// Reads path so that another recipe starts again from its own servings.
	let servings = $derived<number | null>(base && path ? (linked ?? base) : null);
	let units = $state<UnitSystem>('original');
	const factor = $derived(servingsFactor(base, servings));
	const confirmDelete = createConfirmDialog();

	async function addToShoppingList() {
		await mutate(() => api('/api/shopping', { json: shoppingBody(data.path, base, servings) }), {
			failure: `Couldn’t add ${title} to the shopping list`,
			success: `Added ${title} to the shopping list`,
			successToast: { action: { label: 'Open shopping list', href: '/shopping' } }
		});
	}

	async function share() {
		let result;
		try {
			result = await shareLink(navigator, title, location.href);
		} catch (error) {
			toast.error('Couldn’t share the recipe', { description: errorMessage(error) });
			return;
		}
		if (result === 'copied') toast.success('Link copied');
	}

	async function copyCooklang() {
		try {
			await copyText(navigator, data.text);
		} catch (error) {
			toast.error('Couldn’t copy the recipe', { description: errorMessage(error) });
			return;
		}
		toast.success('Cooklang copied');
	}

	async function remove() {
		const isYes = await confirmDelete({
			title: `Delete ${title}?`,
			description: 'The recipe and its photo are removed. Its earlier versions stay in the history.',
			confirmLabel: 'Delete forever',
			cancelLabel: 'Keep it',
			agentConfirm: `Deletes the recipe ${title}`
		});
		if (!isYes) return;
		await mutate(() => api(recipeUrl(data.path, '/api/recipes'), { method: 'DELETE' }), {
			failure: `Couldn’t delete ${title}`,
			success: `Deleted ${title}`,
			after: () => navigate('/')
		});
	}

	function run(action: string) {
		switch (action) {
			case 'share': {
				inBackground(share(), 'Couldn’t share the recipe');
				break;
			}
			case 'copy': {
				inBackground(copyCooklang(), 'Couldn’t copy the recipe');
				break;
			}
			case 'print': {
				print();
				break;
			}
			case 'delete': {
				inBackground(remove(), `Couldn’t delete ${title}`);
				break;
			}
			// No default
		}
	}
</script>

{#each plannedOn({ path }) as date (date)}<p class="p-planned"><DayTag {date} withDate /><span>On this week’s plan</span></p>{/each}
<PageHeader {title} description={data.parsed.meta.description ?? undefined}>
	{#snippet actions()}
		<Button data-variant="solid">
			{#snippet render({ props })}
				<a {...props} href={cookUrl(data.path, base ? servings : null)}>Cook</a>
			{/snippet}
		</Button>
		<Button onclick={addToShoppingList}>Add to shopping list</Button>
		<PlanDialog path={data.path} {title} baseServings={base} {servings} />
		<Button>
			{#snippet render({ props })}
				<a {...props} href={recipeUrl(data.path, '/edit')}>Edit</a>
			{/snippet}
		</Button>
		<Menu onAction={run}>
			<MenuTrigger><span>More</span> <span class="visually-hidden">actions</span></MenuTrigger>
			<MenuContent align="end">
				<MenuItem value="share">Share</MenuItem>
				<MenuItem value="copy">Copy Cooklang</MenuItem>
				<MenuItem value="print">Print</MenuItem>
				<MenuItem>
					{#snippet render({ props })}
						<a {...props} href={recipeUrl(data.path, '/history')}>History</a>
					{/snippet}
				</MenuItem>
				<MenuSeparator />
				<MenuItem value="delete" destructive>Delete</MenuItem>
			</MenuContent>
		</Menu>
	{/snippet}
</PageHeader>

<div class="overview">
	<div class="photo">
		<RecipeImage src={data.summary.image} alt="" loading="eager" />
	</div>
	<div class="about">
		<RecipeMeta recipe={data.parsed} showServings={false} />
		{#if servings}
			<p class="print-only">Servings: {servings}</p>
		{/if}
		<div class="controls" data-print-hide>
			<Field disabled={!base}>
				<FieldLabel>Servings</FieldLabel>
				<ServingsInput bind:value={servings} disabled={!base} />
				{#if !base}
					<FieldDescription>This recipe doesn’t say how many it serves, so it can’t be scaled.</FieldDescription>
				{/if}
			</Field>
			<UnitsField bind:units />
		</div>
	</div>
</div>

<RecipeBody recipe={data.parsed} {factor} {units} />

<ConfirmDialog ask={confirmDelete} />

<style>
	.overview {
		display: grid;
		grid-template-columns: minmax(0, 22rem) 1fr;
		gap: 1.5rem;
		align-items: start;
		margin-bottom: 2rem;
	}

	@media (width <= 40rem) {
		.overview {
			grid-template-columns: 1fr;
		}
	}

	.about {
		display: grid;
		gap: 1.25rem;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem 1.5rem;
		align-items: start;
	}

	.controls :global([data-slot='number-input-group']) {
		max-width: 10rem;
	}

	.print-only {
		display: none;
	}

	@media print {
		.overview {
			grid-template-columns: 12rem 1fr;
			margin-bottom: 1.25rem;
		}

		/* A recipe without a photo prints without the placeholder. */
		.overview:has(:global([data-placeholder])) {
			grid-template-columns: 1fr;
		}

		.photo:has(:global([data-placeholder])) {
			display: none;
		}

		.print-only {
			display: block;
		}
	}
</style>
