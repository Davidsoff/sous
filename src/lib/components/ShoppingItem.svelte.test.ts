import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type * as View from '../cooklang/shopping-view';
import ShoppingItem from './ShoppingItem.svelte';
import { shoppingItem, shoppingUse } from '../../test/fixtures/shopping-item';

function potatoes(extra: Partial<View.ShoppingItem> = {}): View.ShoppingItem {
	const quantities = [{ value: { kind: 'number' as const, value: 2 }, unit: 'kg', scalable: true }];
	return shoppingItem('Potatoes', { quantities, sources: ['Stew'], pantry: '500 g', ...extra });
}

function setup(extra: Partial<View.ShoppingItem> = {}) {
	const onCheckedChange = vi.fn();
	const onMove = vi.fn();
	const onRemove = vi.fn();
	const view = render(ShoppingItem, { item: potatoes(extra), today: '2026-12-22', onCheckedChange, onMove, onRemove });
	return { ...view, onCheckedChange, onMove, onRemove };
}

describe('ShoppingItem', () => {
	it('opens a list of days only for a shopping item with two dates or more, and names the number of other days', async () => {
		const cases: [(string | null)[], string | null, string | null][] = [
			[['2026-12-23'], 'Wed 23 Dec', null],
			[['2026-12-23', null], 'Wed 23 Dec', null],
			[['2026-12-20', '2026-12-21', null], null, null],
			[['2026-12-21', '2026-12-22', '2026-12-23'], 'Wed 23 Dec', '+2 days']
		];
		const { container, rerender } = setup();
		for (const [dates, label, others] of cases) {
			await rerender({ item: potatoes({ uses: dates.map((date) => shoppingUse(date, { sources: ['Stew'] })) }) });
			const heading = container.querySelector('.heading');
			expect(heading?.querySelector(':scope [aria-hidden]')?.textContent ?? null, dates.join(',')).toBe(label);
			expect(heading?.querySelector(':scope .others')?.textContent ?? null, dates.join(',')).toBe(others);
			expect(container.querySelectorAll(':scope li li')).toHaveLength(others ? dates.length : 0);
		}
	});

	it('leaves out the description when there is nothing to say', () => {
		const { container } = setup({ quantities: [], sources: [], pantry: null });
		expect(container.querySelector('[data-slot="field-description"]')).toBeNull();
	});

	it('offers Remove from list only for items typed by hand, when it has a handler, not for a recipe titled "Added by hand"', async () => {
		const user = userEvent.setup();
		const { onRemove, onMove, rerender } = setup({ sources: ['Added by hand'] });
		await user.click(screen.getByRole('button', { name: 'Actions for Potatoes' }));
		await screen.findByRole('menuitem', { name: 'Move to aisle…' });
		expect(screen.queryByRole('menuitem', { name: 'Remove from list' })).toBeNull();
		await user.keyboard('{Escape}');

		await rerender({ item: potatoes({ loose: true }) });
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
