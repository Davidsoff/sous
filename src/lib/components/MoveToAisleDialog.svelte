<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import {
		Combobox,
		ComboboxContent,
		ComboboxEmpty,
		ComboboxInput,
		ComboboxItem,
		ComboboxLabel,
		ComboboxList
	} from '@ui-sdk/svelte/combobox';
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/svelte/dialog';
	import { untrack } from 'svelte';
	import { errorMessage } from '../ui/api';

	interface Props {
		open: boolean;
		item: string;
		current: string | null;
		aisles: string[];
		onMove: (aisle: string) => Promise<void>;
	}

	let { open = $bindable(), item, current, aisles, onMove }: Props = $props();

	let value = $state<string | null>(null);
	let query = $state('');
	let error = $state('');
	let saving = $state(false);

	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			value = current;
			query = current ?? '';
			error = '';
		});
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const aisle = (query.trim() || value || '').trim();
		if (!aisle) {
			error = 'Pick an aisle or type a new one.';
			return;
		}
		if (/[[\]]/.test(aisle)) {
			error = 'An aisle name can’t contain [ or ].';
			return;
		}
		saving = true;
		error = '';
		try {
			await onMove(aisle);
			open = false;
		} catch (failure) {
			error = errorMessage(failure);
		} finally {
			saving = false;
		}
	}
</script>

<Dialog bind:open>
	<DialogBackdrop />
	<DialogContent class="move-dialog">
		<DialogTitle>Move {item} to an aisle</DialogTitle>
		<DialogDescription>Sous remembers the aisle in aisle.conf for every list after this one.</DialogDescription>
		<form class="form" onsubmit={submit}>
			<div class="field">
				<Combobox allowCustomValue bind:value bind:query>
					<ComboboxLabel>Aisle</ComboboxLabel>
					<ComboboxInput placeholder="Pick or type a new aisle" />
					<ComboboxContent>
						<ComboboxEmpty>
							{#snippet children(state)}
								{#if state.empty}New aisle “{state.query}”{/if}
							{/snippet}
						</ComboboxEmpty>
						<ComboboxList>
							{#each aisles as aisle (aisle)}
								<ComboboxItem value={aisle}>{aisle}</ComboboxItem>
							{/each}
						</ComboboxList>
					</ComboboxContent>
				</Combobox>
			</div>
			{#if error}
				<p class="error" role="alert">{error}</p>
			{/if}
			<div class="buttons">
				<DialogClose>Cancel</DialogClose>
				<Button type="submit" data-variant="solid" disabled={saving}>Move item</Button>
			</div>
		</form>
	</DialogContent>
</Dialog>

<style>
	.form {
		display: grid;
		gap: 1rem;
		margin-top: 1rem;
	}

	.field {
		display: grid;
		gap: 0.375rem;
	}

	.error {
		color: var(--ui-destructive);
		font-size: 0.875rem;
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}

	:global(.move-dialog) {
		width: min(28rem, calc(100vw - 2rem));
	}
</style>
