import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import type * as View from '../cooklang/shopping-view';
import ShoppingItem from './ShoppingItem.svelte';

const agent = createAgent({ allow: () => true });

const potatoes: View.ShoppingItem = {
	key: 'potatoes',
	name: 'Potatoes',
	quantities: [{ value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true }],
	optionalQuantities: [],
	sources: ['Stew'],
	loose: false,
	optionalOnly: false,
	checked: false,
	pantry: '500 g',
	uses: ['2026-12-21', '2026-12-23'].map((date) => {
		return {
			date,
			quantities: [{ value: { kind: 'number', value: 1 }, unit: 'kg', scalable: true }],
			optionalQuantities: [],
			sources: ['Stew'],
			loose: false,
			optionalOnly: false
		};
	})
};

test('an agent reads the last day on which the item is needed, and can check off the item and move it to another aisle', async () => {
	const user = userEvent.setup();
	const onCheckedChange = vi.fn();
	const onMove = vi.fn();
	const { container, rerender } = render(ShoppingItem, { item: potatoes, today: '2026-12-22', onCheckedChange, onMove, onRemove: vi.fn() });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => [entry.component, entry.label, entry.row])).toEqual([
		['checkbox', 'Potatoes', 'Needed on Wednesday 23 December Wed 23 Dec 2 kg · For Stew · In pantry: 500 g'],
		['menu', 'Actions for Potatoes', 'Potatoes Needed on Wednesday 23 December Wed 23 Dec 2 kg · For Stew · In pantry:']
	]);
	const box = () => screen.getByRole('checkbox', { name: 'Potatoes' });
	expect(box().getAttribute('aria-checked')).toBe('false');
	await waitFor(() => {
		const ids = box().getAttribute('aria-describedby')?.split(' ') ?? [];
		expect(ids.map((id) => document.querySelector(`#${CSS.escape(id)}`)?.textContent)).toEqual([
			expect.stringMatching(/^Needed on Wednesday 23 December/v),
			'2 kg · For Stew · In pantry: 500 g'
		]);
	});
	expect(screen.getByText('Wed 23 Dec').closest<HTMLElement>('[data-day]')?.dataset['day']).toBe('Wed');
	expect(screen.getByRole('button', { name: 'Actions for Potatoes' }).querySelector('[data-icon="more"]')).toBeTruthy();
	expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(false);

	const result = await agent.act({
		steps: [
			{ ref: 'Potatoes', action: 'setChecked', args: [true] },
			{ ref: 'Actions for Potatoes', action: 'press', args: ['Move to aisle…'] }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(potatoes, true);
	expect(onMove).toHaveBeenCalledExactlyOnceWith(potatoes);

	await rerender({ item: { ...potatoes, checked: true } });
	expect(container.querySelector('li')?.hasAttribute('data-done')).toBe(true);
	expect(screen.getByText('Wed 23 Dec').closest('[data-gray]')).toBeTruthy();
	expect(box().getAttribute('aria-checked')).toBe('true');
	await user.click(screen.getByText('Potatoes'));
	expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), false);
	box().focus();
	await user.keyboard(' ');
	expect(onCheckedChange).toHaveBeenCalledTimes(3);
});
