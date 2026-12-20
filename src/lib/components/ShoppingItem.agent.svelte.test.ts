import { render, screen } from '@testing-library/svelte';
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
	pantry: '500 g'
};

test('an agent can check off an item and move it to another aisle', async () => {
	const user = userEvent.setup();
	const onCheckedChange = vi.fn();
	const onMove = vi.fn();
	const { container, rerender } = render(ShoppingItem, { item: potatoes, onCheckedChange, onMove, onRemove: vi.fn() });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => [entry.component, entry.label, entry.row])).toEqual([
		['checkbox', 'Potatoes', '2 kg · For Stew · In pantry: 500 g'],
		['menu', 'Actions for Potatoes', 'Potatoes 2 kg · For Stew · In pantry: 500 g']
	]);
	const box = () => screen.getByRole('checkbox', { name: 'Potatoes' });
	expect(box().getAttribute('aria-checked')).toBe('false');
	expect(box().getAttribute('aria-describedby')).toBeTruthy();
	expect(screen.getByText('2 kg · For Stew · In pantry: 500 g').id).toBe(box().getAttribute('aria-describedby'));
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
	expect(box().getAttribute('aria-checked')).toBe('true');
	await user.click(screen.getByText('Potatoes'));
	expect(onCheckedChange).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'potatoes' }), false);
	box().focus();
	await user.keyboard(' ');
	expect(onCheckedChange).toHaveBeenCalledTimes(3);
});
