import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PantryItem } from '../cooklang/pantry';
import { ApiError } from '../ui/api';
import type { PantryItemBody } from '../ui/pantry';
import PantryItemDialog from './PantryItemDialog.svelte';

type Save = (item: PantryItemBody, original: { name: string; section: string } | null) => Promise<void>;

const rice: PantryItem = {
	name: 'Rice',
	section: 'cupboard',
	quantity: { value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true },
	low: { value: { kind: 'number', value: 500 }, unit: 'g', scalable: true },
	expire: '05.01.2027',
	bought: '2026-12-01'
};

function setup(options: { item?: PantryItem | null; onSave?: Save } = {}) {
	const onSave = vi.fn<Save>(options.onSave ?? (async () => {}));
	const view = render(PantryItemDialog, { open: true, item: options.item ?? null, sections: ['cupboard', 'fridge'], onSave });
	return { ...view, onSave };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const section = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Section' });
const save = () => screen.getByRole('button', { name: 'Save item' });

describe('PantryItemDialog', () => {
	it('adds a new item with typed amounts and a new section', async () => {
		const user = userEvent.setup();
		const { onSave } = setup();
		expect(await screen.findByRole('dialog', { name: 'Add to the pantry' })).toBeTruthy();
		expect(field('Name').value).toBe('');
		expect(section().value).toBe('');
		await user.type(field('Name'), ' Oats ');
		await user.type(section(), 'Shelf');
		await user.type(field('Quantity'), '1 1/2 kg');
		await user.type(field('Running low at'), '250 g');
		await user.click(save());
		expect(onSave).toHaveBeenCalledWith(
			{ name: 'Oats', section: 'Shelf', quantity: '1.5%kg', low: '250%g', expire: null, bought: null },
			null
		);
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
	});

	it('picks a listed section', async () => {
		const user = userEvent.setup();
		const { onSave } = setup();
		await user.type(field('Name'), 'Butter');
		await user.click(section());
		await user.click(await screen.findByRole('option', { name: 'fridge' }));
		await user.click(save());
		expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Butter', section: 'fridge', quantity: null, low: null }), null);
	});

	it('fills in the item being edited and keeps what is unchanged', async () => {
		const user = userEvent.setup();
		const { onSave } = setup({ item: rice });
		expect(await screen.findByRole('dialog', { name: 'Edit Rice' })).toBeTruthy();
		expect(field('Name').value).toBe('Rice');
		expect(section().value).toBe('cupboard');
		expect(field('Quantity').value).toBe('2 kg');
		expect(field('Running low at').value).toBe('500 g');
		await user.click(save());
		expect(onSave).toHaveBeenCalledWith(
			{ name: 'Rice', section: 'cupboard', quantity: '2%kg', low: '500%g', expire: '05.01.2027', bought: '01.12.2026' },
			{ name: 'Rice', section: 'cupboard' }
		);
	});

	it('renames an item and moves it to another section', async () => {
		const user = userEvent.setup();
		const { onSave } = setup({ item: rice });
		await user.clear(field('Name'));
		await user.type(field('Name'), 'Basmati rice');
		await user.clear(section());
		await user.click(section());
		await user.click(await screen.findByRole('option', { name: 'fridge' }));
		await user.clear(field('Running low at'));
		await user.click(save());
		expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Basmati rice', section: 'fridge', low: null }), {
			name: 'Rice',
			section: 'cupboard'
		});
	});

	it('asks for a name and a section before saving', async () => {
		const user = userEvent.setup();
		const { onSave } = setup();
		await user.click(save());
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toBe('Name the item.');
		await user.type(field('Name'), 'Oats');
		await user.click(save());
		expect(screen.getByRole('alert').textContent).toBe('Pick a section or type a new one.');
		expect(onSave).not.toHaveBeenCalled();
	});

	it('shows a duplicate on the name field and keeps the dialog open', async () => {
		const user = userEvent.setup();
		setup({
			item: rice,
			onSave: async () => {
				throw new ApiError('Rice is already in fridge', 409);
			}
		});
		await user.click(save());
		// The dialog scope leaves out the live region, which gets the same text 100 ms later.
		const dialog = within(screen.getByRole('dialog', { name: 'Edit Rice' }));
		expect(await dialog.findByText('Rice is already in fridge')).toBeTruthy();
		expect(field('Name').getAttribute('aria-invalid')).toBe('true');
		expect(screen.queryByRole('alert')).toBeNull();
		await user.type(field('Name'), 'x');
		expect(dialog.queryByText('Rice is already in fridge')).toBeNull();
		expect(field('Name').hasAttribute('aria-invalid')).toBe(false);
	});

	it('shows other errors from the server in the form', async () => {
		const user = userEvent.setup();
		setup({
			item: rice,
			onSave: async () => {
				throw new ApiError('"expire" must be a date', 400);
			}
		});
		await user.click(save());
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toBe('"expire" must be a date');
		expect(screen.getByRole('dialog', { name: 'Edit Rice' })).toBeTruthy();
		expect(save().hasAttribute('disabled')).toBe(false);
	});

	it('closes on Cancel without saving', async () => {
		const user = userEvent.setup();
		const { onSave } = setup();
		await user.click(await screen.findByRole('button', { name: 'Cancel' }));
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).toBeNull();
		});
		expect(onSave).not.toHaveBeenCalled();
	});
});
