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
	import { DateInput } from '@ui-sdk/svelte/date-input';
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { untrack } from 'svelte';
	import type { PantryItem } from '../cooklang/pantry';
	import { ApiError, errorMessage } from '../ui/api';
	import { formProblem, pantryBody, pantryForm, type PantryForm, type PantryItemBody } from '../ui/pantry';

	interface Props {
		open: boolean;
		item: PantryItem | null;
		section?: string;
		sections: string[];
		onSave: (item: PantryItemBody, original: { name: string; section: string } | null) => Promise<void>;
	}

	let { open = $bindable(), item, section = '', sections, onSave }: Props = $props();

	let form = $state<PantryForm>(pantryForm(null));
	let sectionChoice = $state<string | null>(null);
	let error = $state('');
	let nameError = $state('');
	let saving = $state(false);
	let generation = $state(0);

	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			form = pantryForm(item, section);
			sectionChoice = form.section || null;
			error = '';
			nameError = '';
			generation++;
		});
	});

	const title = $derived(item ? `Edit ${item.name}` : 'Add to the pantry');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const current = { ...form, section: form.section.trim() || sectionChoice || '' };
		const problem = formProblem(current);
		if (problem) {
			error = problem;
			return;
		}
		saving = true;
		error = '';
		nameError = '';
		try {
			await onSave(pantryBody(current), item ? { name: item.name, section: item.section } : null);
			open = false;
		} catch (failure) {
			if (failure instanceof ApiError && failure.status === 409) nameError = failure.message;
			else error = errorMessage(failure);
		} finally {
			saving = false;
		}
	}
</script>

<Dialog bind:open>
	<DialogBackdrop />
	<DialogContent class="pantry-dialog" keepMounted>
		<DialogTitle>{title}</DialogTitle>
		<DialogDescription>Saved to config/pantry.conf in your recipe repository.</DialogDescription>
		{#key generation}
			<form class="form" onsubmit={submit}>
				<Field invalid={nameError ? true : undefined}>
					<FieldLabel>Name</FieldLabel>
					<Input bind:value={form.name} maxlength={200} autocomplete="off" oninput={() => (nameError = '')} />
					{#if nameError}
						<FieldError match>{nameError}</FieldError>
					{/if}
				</Field>
				<div class="field">
					<Combobox allowCustomValue bind:value={sectionChoice} bind:query={form.section}>
						<ComboboxLabel>Section</ComboboxLabel>
						<ComboboxInput placeholder="Pick or type a new section" maxlength={100} />
						<ComboboxContent>
							<ComboboxEmpty>
								{#snippet children(state)}
									{#if state.empty}New section “{state.query}”{/if}
								{/snippet}
							</ComboboxEmpty>
							<ComboboxList>
								{#each sections as name (name)}
									<ComboboxItem value={name}>{name}</ComboboxItem>
								{/each}
							</ComboboxList>
						</ComboboxContent>
					</Combobox>
				</div>
				<div class="pair">
					<Field>
						<FieldLabel>Quantity</FieldLabel>
						<Input bind:value={form.quantity} maxlength={100} autocomplete="off" placeholder="2 kg" />
					</Field>
					<Field>
						<FieldLabel>Running low at</FieldLabel>
						<Input bind:value={form.low} maxlength={100} autocomplete="off" placeholder="500 g" />
						<FieldDescription>Optional</FieldDescription>
					</Field>
				</div>
				<div class="pair">
					<Field>
						<FieldLabel>Expires</FieldLabel>
						<DateInput bind:value={form.expire} />
					</Field>
					<Field>
						<FieldLabel>Bought</FieldLabel>
						<DateInput bind:value={form.bought} />
					</Field>
				</div>
				{#if error}
					<p class="error" role="alert">{error}</p>
				{/if}
				<div class="buttons">
					<DialogClose>Cancel</DialogClose>
					<Button type="submit" data-variant="solid" disabled={saving}>Save item</Button>
				</div>
			</form>
		{/key}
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

	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		gap: 1rem;
		align-items: start;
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

	:global(.pantry-dialog) {
		width: min(32rem, calc(100vw - 2rem));
	}
</style>
