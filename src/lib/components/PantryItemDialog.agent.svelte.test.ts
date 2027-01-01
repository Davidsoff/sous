import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import type { PantryItem } from '../cooklang/pantry';
import { ApiError } from '../ui/api';
import type { PantryItemBody } from '../ui/pantry';
import PantryItemDialog from './PantryItemDialog.svelte';

type Save = (item: PantryItemBody, original: { name: string; section: string } | null) => Promise<void>;

const agent = createAgent({ allow: () => true });

const rice: PantryItem = {
	name: 'Rice',
	section: 'cupboard',
	quantity: { value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true },
	low: { value: { kind: 'number', value: 500 }, unit: 'g', scalable: true },
	expire: '05.01.2027',
	bought: '2026-12-01'
};

function entries() {
	return agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
}

function values() {
	return Object.fromEntries(entries().map((entry): [string, unknown] => [String(entry.label), entry['value']]));
}

function dialogText() {
	return entries()
		.find((entry) => entry.component === 'dialog')
		?.text?.at(-1);
}

const FIELDS = 'Name Storage place Quantity Running low at Optional Expires Bought';
const save = { steps: [{ ref: 'Save item', action: 'press' as const }] };

test('an agent can add an item with amounts, dates and a new section, after it reads what is missing', async () => {
	const onSave = vi.fn<Save>(async () => {});
	const props = $state({ open: true, item: null, sections: ['cupboard', 'fridge'], onSave });
	render(PantryItemDialog, props);
	await screen.findByRole('dialog', { name: 'Add to the pantry' });

	for (const entry of entries()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries().map((entry) => [entry.component, entry.label])).toEqual([
		['dialog', 'Add to the pantry'],
		['input', 'Name'],
		['combobox', 'Storage place'],
		['input', 'Quantity'],
		['input', 'Running low at'],
		['date-input', 'Expires'],
		['date-input', 'Bought'],
		['button', 'Save item']
	]);
	expect(entries().at(0)?.text?.slice(0, 2)).toEqual(['Add to the pantry', 'Saved to config/pantry.conf in your recipe repository.']);
	expect(entries().at(0)?.buttons).toEqual(['Cancel', 'Save item']);

	const unnamed = await agent.act(save);
	expect(unnamed.ok, unnamed.error?.message).toBe(true);
	expect(dialogText()).toBe(`${FIELDS} Name the item.`);
	const noSection = await agent.act({ steps: [{ ref: 'Name', action: 'setValue', args: ['Oats'] }, ...save.steps] });
	expect(noSection.ok, noSection.error?.message).toBe(true);
	expect(dialogText()).toBe(`${FIELDS} Pick a storage place or type a new one.`);
	const cancelled = await agent.act({ steps: [{ ref: 'Add to the pantry', action: 'press', args: ['Cancel'] }] });
	expect(cancelled.ok, cancelled.error?.message).toBe(true);
	expect(props.open).toBe(false);
	expect(onSave).not.toHaveBeenCalled();

	props.open = true;
	await screen.findByRole('dialog', { name: 'Add to the pantry' });
	expect(dialogText()).toBe(FIELDS);
	expect(values()).toMatchObject({ Name: '', 'Storage place': null, Quantity: '', 'Running low at': '', Expires: null, Bought: null });
	const added = await agent.act({
		steps: [
			{ ref: 'Name', action: 'setValue', args: [' Oats '] },
			{ ref: 'Storage place', action: 'setValue', args: ['Shelf'] },
			{ ref: 'Quantity', action: 'setValue', args: ['1 1/2 kg'] },
			{ ref: 'Running low at', action: 'setValue', args: ['250 g'] },
			{ ref: 'Expires', action: 'setValue', args: ['2027-03-01'] },
			{ ref: 'Bought', action: 'setValue', args: ['2026-12-14'] },
			...save.steps
		]
	});
	expect(added.ok, added.error?.message).toBe(true);
	expect(onSave).toHaveBeenCalledExactlyOnceWith(
		{ name: 'Oats', section: 'Shelf', quantity: '1.5%kg', low: '250%g', expire: '01.03.2027', bought: '14.12.2026' },
		null
	);
	await waitFor(() => {
		expect(props.open).toBe(false);
	});
});

test('an agent can rename an item and move it to a listed section, after it reads a duplicate name and a server error', async () => {
	const onSave = vi
		.fn<Save>()
		.mockRejectedValueOnce(new ApiError('Rice is already in fridge', 409))
		.mockRejectedValueOnce(new ApiError('"expire" must be a date', 400))
		.mockResolvedValueOnce();
	const props = $state({ open: true, item: rice, sections: ['cupboard', 'fridge'], onSave });
	render(PantryItemDialog, props);
	await screen.findByRole('dialog', { name: 'Edit Rice' });
	expect(values()).toMatchObject({
		Name: 'Rice',
		'Storage place': 'cupboard',
		Quantity: '2 kg',
		'Running low at': '500 g',
		Expires: '2027-01-05',
		Bought: '2026-12-01'
	});

	const duplicate = await agent.act(save);
	expect(duplicate.ok, duplicate.error?.message).toBe(true);
	await waitFor(() => {
		expect(entries().find((entry) => entry.component === 'field')?.['errors']).toEqual(['Rice is already in fridge']);
	});
	const name = screen.getByRole('textbox', { name: 'Name' });
	expect(name.getAttribute('aria-invalid')).toBe('true');
	expect(screen.queryByRole('alert')).toBeNull();
	const renamed = await agent.act({ steps: [{ ref: 'Name', action: 'setValue', args: ['Basmati rice'] }] });
	expect(renamed.ok, renamed.error?.message).toBe(true);
	expect(entries().some((entry) => entry.component === 'field')).toBe(false);
	expect(name.hasAttribute('aria-invalid')).toBe(false);

	const refused = await agent.act(save);
	expect(refused.ok, refused.error?.message).toBe(true);
	await waitFor(() => {
		expect(dialogText()).toBe(`${FIELDS} "expire" must be a date`);
	});
	expect(props.open).toBe(true);
	expect(screen.getByRole('button', { name: 'Save item' }).hasAttribute('disabled')).toBe(false);

	const saved = await agent.act({
		steps: [{ ref: 'Storage place', action: 'setValue', args: ['fridge'] }, { ref: 'Running low at', action: 'clear' }, ...save.steps]
	});
	expect(saved.ok, saved.error?.message).toBe(true);
	expect(onSave).toHaveBeenLastCalledWith(
		{ name: 'Basmati rice', section: 'fridge', quantity: '2%kg', low: null, expire: '05.01.2027', bought: '01.12.2026' },
		{ name: 'Rice', section: 'cupboard' }
	);
	await waitFor(() => {
		expect(props.open).toBe(false);
	});
});
