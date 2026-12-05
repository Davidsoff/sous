<script lang="ts">
	import { onMount } from 'svelte';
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
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/svelte/menu';
	import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from '@ui-sdk/svelte/number-input';
	import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/svelte/segmented-control';
	import { toast } from '@ui-sdk/svelte/toast';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import RecipeBody from '#lib/components/RecipeBody.svelte';
	import RecipeImage from '#lib/components/RecipeImage.svelte';
	import RecipeMeta from '#lib/components/RecipeMeta.svelte';
	import type { UnitSystem } from '#lib/cooklang/types.ts';
	import { api, errorMessage, recipeUrl } from '#lib/ui/api.ts';
	import { navigate, refresh } from '#lib/ui/kit.ts';
	import { cookUrl, copyText, loadUnitSystem, saveUnitSystem, shareLink, shoppingBody, unitSystemFrom } from '#lib/ui/recipe-page.ts';
	import { servingsFactor } from '#lib/ui/recipe-view.ts';
	import PlanDialog from './PlanDialog.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const storage = () => globalThis.localStorage;
	const title = $derived(data.parsed.meta.title ?? data.summary.title);
	const base = $derived(data.parsed.meta.servings);
	let servings = $derived<number | null>(base ? (data.servings ?? base) : null);
	let units = $state<UnitSystem>('original');
	const factor = $derived(servingsFactor(base, servings));
	const confirmDelete = createConfirm<{ title: string }>();

	onMount(() => {
		units = loadUnitSystem(storage);
	});

	function chooseUnits(value: string | null) {
		units = unitSystemFrom(value);
		saveUnitSystem(storage, units);
	}

	async function addToShoppingList() {
		try {
			await api('/api/shopping', { json: shoppingBody(data.path, base, servings) });
		} catch (error) {
			toast.error(`Couldn’t add ${title} to the shopping list`, { description: errorMessage(error) });
			return;
		}
		toast.success(`Added ${title} to the shopping list`, { action: { label: 'Open shopping list', href: '/shopping' } });
		await refresh();
	}

	async function share() {
		try {
			const result = await shareLink(navigator, title, location.href);
			if (result === 'copied') toast.success('Link copied');
		} catch (error) {
			toast.error('Couldn’t share the recipe', { description: errorMessage(error) });
		}
	}

	async function copyCooklang() {
		try {
			await copyText(navigator, data.text);
			toast.success('Cooklang copied');
		} catch (error) {
			toast.error('Couldn’t copy the recipe', { description: errorMessage(error) });
		}
	}

	async function remove() {
		if (!(await confirmDelete({ title }))) return;
		try {
			await api(recipeUrl(data.path, '/api/recipes'), { method: 'DELETE' });
		} catch (error) {
			toast.error(`Couldn’t delete ${title}`, { description: errorMessage(error) });
			return;
		}
		toast.success(`Deleted ${title}`);
		await navigate('/');
	}

	function run(action: string) {
		if (action === 'share') void share();
		else if (action === 'copy') void copyCooklang();
		else if (action === 'print') window.print();
		else if (action === 'delete') void remove();
	}
</script>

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
				<NumberInput bind:value={servings} min={1} max={100} disabled={!base}>
					<NumberInputGroup>
						<NumberInputDecrement aria-label="Fewer servings" />
						<NumberInputControl />
						<NumberInputIncrement aria-label="More servings" />
					</NumberInputGroup>
				</NumberInput>
				{#if !base}
					<FieldDescription>This recipe doesn’t say how many it serves, so it can’t be scaled.</FieldDescription>
				{/if}
			</Field>
			<Field>
				<FieldLabel>Units</FieldLabel>
				<SegmentedControl value={units} onValueChange={chooseUnits}>
					<SegmentedControlIndicator />
					<SegmentedControlItem value="original">Original</SegmentedControlItem>
					<SegmentedControlItem value="metric">Metric</SegmentedControlItem>
					<SegmentedControlItem value="imperial">Imperial</SegmentedControlItem>
				</SegmentedControl>
			</Field>
		</div>
	</div>
</div>

<RecipeBody recipe={data.parsed} {factor} {units} />

<AlertDialog controller={confirmDelete.controller}>
	<AlertDialogBackdrop />
	<AlertDialogContent>
		<AlertDialogTitle>Delete {title}?</AlertDialogTitle>
		<AlertDialogDescription>The recipe and its photo are removed. Its earlier versions stay in the history.</AlertDialogDescription>
		<div class="confirm-buttons">
			<AlertDialogClose>Keep it</AlertDialogClose>
			<AlertDialogClose value="confirm" data-agent-confirm={`Deletes the recipe ${title}`}>Delete forever</AlertDialogClose>
		</div>
	</AlertDialogContent>
</AlertDialog>

<style>
	.overview {
		display: grid;
		grid-template-columns: minmax(0, 22rem) 1fr;
		gap: 1.5rem;
		align-items: start;
		margin-bottom: 2rem;
	}

	@media (max-width: 40rem) {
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

	.confirm-buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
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
