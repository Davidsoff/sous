import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import { shoppingItem } from '../../test/fixtures/shopping-item';
import InBasketGroup from './InBasketGroup.svelte';

const agent = createAgent({ allow: () => true });

test('an agent checks off an item or the order, puts an item back, and reads an item with a missing amount', async () => {
	const onCheckedChange = vi.fn();
	const onArrived = vi.fn();
	const onPutBack = vi.fn();
	const eggs = shoppingItem('Eggs');
	const onions = shoppingItem('Onions');
	const items = [
		{ item: eggs, notes: [], hasMissing: false, checked: false },
		{ item: onions, notes: ['3', 'The rest is left to buy'], hasMissing: true, checked: false }
	];
	const { rerender } = render(InBasketGroup, { supermarket: 'Albert Heijn', items, onCheckedChange, onArrived, onPutBack });
	expect(agent.snapshot().map((entry) => [entry.component, entry.label])).toEqual([
		['button', 'Order arrived at Albert Heijn'],
		['checkbox', 'Eggs'],
		['menu', 'Actions for Eggs in basket at Albert Heijn'],
		['text', 'Onions 3 · The rest is left to buy'],
		['menu', 'Actions for Onions in basket at Albert Heijn']
	]);
	const result = await agent.act({ steps: [{ ref: 'Eggs', action: 'setChecked', args: [true] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(onCheckedChange).toHaveBeenCalledWith(eggs, true);
	const menu = 'Actions for Onions in basket at Albert Heijn';
	const putBack = await agent.act({ steps: [{ ref: menu, action: 'press', args: ['Put back on the list'] }] });
	expect(putBack.ok, putBack.error?.message).toBe(true);
	expect(onPutBack).toHaveBeenCalledWith(onions);
	const arrived = await agent.act({ steps: [{ ref: 'Order arrived at Albert Heijn', action: 'press' }] });
	expect(arrived.ok, arrived.error?.message).toBe(true);
	expect(onArrived).toHaveBeenCalledOnce();
	await rerender({ items: [{ item: eggs, notes: [], hasMissing: false, checked: true }] });
	expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('true');
	expect(screen.getByRole('listitem').dataset['done']).toBe('true');
});
