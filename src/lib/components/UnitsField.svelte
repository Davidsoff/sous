<script lang="ts">
	import { onMount } from 'svelte';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/svelte/segmented-control';
	import { toast } from '@ui-sdk/svelte/toast';
	import type { UnitSystem } from '../cooklang/types';
	import { loadUnitSystem, saveUnitSystem, unitSystemFrom } from '../ui/recipe-page';

	interface Props {
		units?: UnitSystem;
		label?: string;
		description?: string;
	}

	let { units = $bindable('original'), label = 'Units', description }: Props = $props();

	const storage = () => globalThis.localStorage;

	onMount(() => {
		units = loadUnitSystem(storage);
	});

	function choose(value: string | null) {
		units = unitSystemFrom(value);
		if (!saveUnitSystem(storage, units)) toast.error('This browser won’t keep preferences, so the choice lasts until you reload.');
	}
</script>

<Field>
	<FieldLabel>{label}</FieldLabel>
	<SegmentedControl value={units} onValueChange={choose}>
		<SegmentedControlIndicator />
		<SegmentedControlItem value="original">Original</SegmentedControlItem>
		<SegmentedControlItem value="metric">Metric</SegmentedControlItem>
		<SegmentedControlItem value="imperial">Imperial</SegmentedControlItem>
	</SegmentedControl>
	{#if description}
		<FieldDescription>{description}</FieldDescription>
	{/if}
</Field>
