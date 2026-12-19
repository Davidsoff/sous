import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type * as View from '../cooklang/shopping-view';
import ShoppingItem from './ShoppingItem.svelte';

function shoppingItem(extra: Partial<View.ShoppingItem> = {}): View.ShoppingItem {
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
		...extra
	};
}

function setup(extra: Partial<View.ShoppingItem> = {}) {
	const onCheckedChange = vi.fn();
	const onMove = vi.fn();
	const onRemove = vi.fn();
	const view = render(ShoppingItem, { item: shoppingItem(extra), onCheckedChange, onMove, onRemove });
	return { ...view, onCheckedChange, onMove, onRemove };
}

describe('ShoppingItem', () => {
	it('leaves out the description when there is nothing to say', () => {
		const { container } = setup({ quantities: [], sources: [], pantry: null });
		expect(container.querySelector('[data-slot="field-description"]')).toBeNull();
	});

	it('names the checkbox after the item, describes it, reports checks and shows a checked item as done', async () => {
		const user = userEvent.setup();
		const { container, onCheckedChange, rerender } = setup();
		const box = () => screen.getByRole('checkbox', { name: 'Potatoes' });
		expect(box().getAttribute('aria-checked')).toBe('false');
		expect(screen.getByText('2 kg · For Stew · In pantry: 500 g')).toBeTruthy();
		expect(box().getAttribute('aria-describedby')).toBeTruthy();
		expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(false);
		expect(screen.getByRole('button', { name: 'Actions for Potatoes' }).querySelector('[data-icon="more"]')).toBeTruthy();

		await user.click(box());
		expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), true);
		await user.click(screen.getByText('Potatoes'));
		expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), false);
		box().focus();
		await user.keyboard(' ');
		expect(onCheckedChange).toHaveBeenCalledTimes(3);

		await rerender({ item: shoppingItem({ checked: true }) });
		expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(true);
		expect(box().getAttribute('aria-checked')).toBe('true');
		await user.click(box());
		expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), false);
	});

	it('offers Move to aisle, but not Remove from list for recipe ingredients, also of a recipe titled "Added by hand"', async () => {
		const user = userEvent.setup();
		const { onMove } = setup({ sources: ['Added by hand'] });
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Move to aisle…' }));
		expect(screen.queryByRole('menuitem', { name: 'Remove from list' })).toBeNull();
		expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ name: 'Potatoes' }));
	});

	it('offers Remove from list only for items typed by hand, when it has a handler', async () => {
		const user = userEvent.setup();
		const { onRemove, onMove, rerender } = setup({ loose: true });
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await user.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
		expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ name: 'Potatoes' }));
		expect(onMove).not.toHaveBeenCalled();

		await rerender({ onRemove: undefined });
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await screen.findByRole('menuitem', { name: 'Move to aisle…' });
		expect(screen.queryByRole('menuitem', { name: 'Remove from list' })).toBeNull();
	});
});
