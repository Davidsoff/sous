<script lang="ts">
	import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/svelte/dialog';
	import { untrack } from 'svelte';
	import CreatableCombobox from './CreatableCombobox.svelte';
	import DialogActions from './DialogActions.svelte';

	interface Props {
		open: boolean;
		item: string;
		current: string | null;
		aisles: string[];
		onMove: (aisle: string) => Promise<void>;
		finalFocus: () => HTMLElement | null;
	}

	let { open = $bindable(), item, current, aisles, onMove, finalFocus }: Props = $props();

	let value = $state<string | null>(null);
	let query = $state('');
	let error = $state('');

	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			value = current;
			query = current ?? '';
			error = '';
		});
	});

	async function move() {
		const typed = query.trim();
		const aisle = (typed === '' ? (value ?? '') : typed).trim();
		if (!aisle) throw new Error('Pick an aisle or type a new one.');
		if (/[\[\]]/v.test(aisle)) throw new Error('An aisle name can’t contain [ or ].');
		await onMove(aisle);
	}
</script>

<Dialog bind:open>
	<DialogBackdrop />
	<DialogContent class="move-dialog" {finalFocus}>
		<div class="heading">
			<DialogTitle>Move {item} to an aisle</DialogTitle>
			<DialogDescription>Sous remembers the aisle in aisle.conf for every list after this one.</DialogDescription>
		</div>
		<CreatableCombobox label="Aisle" placeholder="Pick or type a new aisle" noun="aisle" options={aisles} bind:value bind:query />
		<DialogActions bind:error confirmLabel="Move item" action={move} />
	</DialogContent>
</Dialog>

<style>
	:global(.move-dialog) {
		display: grid;
		gap: 1rem;
		width: min(28rem, calc(100vw - 2rem));
	}

	.heading {
		display: grid;
		gap: 0.25rem;
	}
</style>
