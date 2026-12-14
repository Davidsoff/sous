import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ShoppingItem as ShoppingItemData } from '../cooklang/shopping-view';
import ShoppingItem from './ShoppingItem.svelte';

function row(extra: Partial<ShoppingItemData> = {}): ShoppingItemData {
	return {
		key: 'potatoes',
		name: 'Potatoes',
		quantities: [{ value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true }],
		optionalQuantities: [],
		sources: ['Stew'],
		loose: false,
		optionalOnly: false,
		checked: false,
		pantry: '500 g',
		names: ['potatoes'],
		...extra
	};
}

function setup(extra: Partial<ShoppingItemData> = {}, isRemovable = true) {
	const onCheckedChange = vi.fn();
	const onMove = vi.fn();
	const onRemove = vi.fn();
	const view = render(ShoppingItem, { row: row(extra), onCheckedChange, onMove, onRemove: isRemovable ? onRemove : undefined });
	return { ...view, onCheckedChange, onMove, onRemove };
}

describe('ShoppingItem', () => {
	it('names the checkbox after the item and describes amounts, recipes and pantry stock', () => {
		const { container } = setup();
		const box = screen.getByRole('checkbox', { name: 'Potatoes' });
		expect(box.getAttribute('aria-checked')).toBe('false');
		expect(screen.getByText('2 kg · For Stew · In pantry: 500 g')).toBeTruthy();
		expect(box.getAttribute('aria-describedby')).toBeTruthy();
		expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(false);
		expect(screen.getByRole('button', { name: 'Actions for Potatoes' }).querySelector('[data-icon="more"]')).toBeTruthy();
	});

	it('leaves out the description when there is nothing to say', () => {
		const { container } = setup({ quantities: [], sources: [], pantry: null });
		expect(container.querySelector('[data-slot="field-description"]')).toBeNull();
	});

	it('reports a check with the mouse and with Space', async () => {
		const user = userEvent.setup();
		const { onCheckedChange } = setup();
		await user.click(screen.getByRole('checkbox', { name: 'Potatoes' }));
		expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), true);
		await user.click(screen.getByText('Potatoes'));
		expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), false);
		screen.getByRole('checkbox', { name: 'Potatoes' }).focus();
		await user.keyboard(' ');
		expect(onCheckedChange).toHaveBeenCalledTimes(3);
	});

	it('shows a checked item as done and reports unchecking', async () => {
		const user = userEvent.setup();
		const { container, onCheckedChange } = setup({ checked: true });
		expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(true);
		const box = screen.getByRole('checkbox', { name: 'Potatoes' });
		expect(box.getAttribute('aria-checked')).toBe('true');
		await user.click(box);
		expect(onCheckedChange).toHaveBeenCalledWith(expect.objectContaining({ key: 'potatoes' }), false);
	});

	it('offers Move to aisle in its menu', async () => {
		const user = userEvent.setup();
		const { onMove } = setup();
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Move to aisle…' }));
		expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ name: 'Potatoes' }));
	});

	it('offers Remove from list only for items typed by hand', async () => {
		const user = userEvent.setup();
		const { onRemove, onMove } = setup({ loose: true });
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
		expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ name: 'Potatoes' }));
		expect(onMove).not.toHaveBeenCalled();
	});

	it('leaves Remove from list out for recipe ingredients, also of a recipe titled "Added by hand"', async () => {
		const user = userEvent.setup();
		setup({ sources: ['Added by hand'] });
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await screen.findByRole('menuitem', { name: 'Move to aisle…' });
		expect(screen.queryByRole('menuitem', { name: 'Remove from list' })).toBeNull();
	});

	it('does not offer removal without a handler', async () => {
		const user = userEvent.setup();
		setup({ loose: true }, false);
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await screen.findByRole('menuitem', { name: 'Move to aisle…' });
		expect(screen.queryByRole('menuitem', { name: 'Remove from list' })).toBeNull();
	});
});
