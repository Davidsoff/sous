<script lang="ts">
	import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { untrack } from 'svelte';
	import DialogActions from '#lib/components/DialogActions.svelte';

	interface Props {
		open: boolean;
		item: string;
		supermarket: string;
		onChoose: (address: string) => Promise<void>;
		finalFocus: () => HTMLElement | null;
	}

	let { open = $bindable(), item, supermarket, onChoose, finalFocus }: Props = $props();

	let address = $state('');
	let error = $state('');

	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			address = '';
			error = '';
		});
	});

	async function choose() {
		if (!address.trim()) throw new Error('Paste the address of a product.');
		await onChoose(address);
	}
</script>

<Dialog bind:open>
	<DialogBackdrop />
	<DialogContent class="product-dialog" {finalFocus}>
		<div class="heading">
			<DialogTitle>Match {item} with a product</DialogTitle>
			<DialogDescription>Sous uses this product at {supermarket} for {item} on every list after this one.</DialogDescription>
		</div>
		<Field>
			<FieldLabel>Product address</FieldLabel>
			<Input bind:value={address} inputmode="url" maxlength={2000} autocomplete="off" />
			<FieldDescription>Open the product at {supermarket} in your browser, then copy its address and paste it here.</FieldDescription>
		</Field>
		<DialogActions bind:error confirmLabel="Use this product" action={choose} />
	</DialogContent>
</Dialog>

<style>
	:global(.product-dialog) {
		display: grid;
		gap: 1rem;
		width: min(32rem, calc(100vw - 2rem));
	}

	.heading {
		display: grid;
		gap: 0.25rem;
	}
</style>
