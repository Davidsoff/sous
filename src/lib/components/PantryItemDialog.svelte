<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { DateInput } from '@ui-sdk/svelte/date-input';
	import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/svelte/dialog';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import { Input } from '@ui-sdk/svelte/input';
	import { untrack } from 'svelte';
	import type { PantryItem } from '../cooklang/pantry';
	import { ApiError, errorMessage } from '../ui/api';
	import { formProblem, pantryBody, pantryForm, type PantryForm, type PantryItemBody } from '../ui/pantry';
	import CreatableCombobox from './CreatableCombobox.svelte';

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
	let isSaving = $state(false);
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
		const typedSection = form.section.trim();
		const current = { ...form, section: typedSection === '' ? (sectionChoice ?? '') : typedSection };
		const problem = formProblem(current);
		if (problem) {
			error = problem;
			return;
		}
		isSaving = true;
		error = '';
		nameError = '';
		const original = item ? { name: item.name, section: item.section } : null;
		try {
			await onSave(pantryBody(current), original);
			open = false;
		} catch (error_) {
			if (error_ instanceof ApiError && error_.status === 409) nameError = error_.message;
			else error = errorMessage(error_);
		} finally {
			isSaving = false;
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
				<Field {...nameError ? { invalid: true } : {}}>
					<FieldLabel>Name</FieldLabel>
					<Input bind:value={form.name} maxlength={200} autocomplete="off" oninput={() => (nameError = '')} />
					{#if nameError}
						<FieldError match>{nameError}</FieldError>
					{/if}
				</Field>
				<CreatableCombobox
					label="Storage place"
					placeholder="Pick or type a new storage place"
					noun="storage place"
					options={sections}
					bind:value={sectionChoice}
					bind:query={form.section}
					maxlength={100}
				/>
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
					<Button type="submit" data-variant="solid" disabled={isSaving}>Save item</Button>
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
