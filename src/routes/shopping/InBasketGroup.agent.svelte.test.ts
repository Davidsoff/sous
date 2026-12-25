import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import { shoppingItem } from '../../test/fixtures/shopping-item';
import InBasketGroup from './InBasketGroup.svelte';

const agent = createAgent({ allow: () => true });

test('an agent checks off an item that is fully in basket, and reads an item with a missing amount', async () => {
	const onCheckedChange = vi.fn();
	const eggs = shoppingItem('Eggs');
	const items = [
		{ item: eggs, notes: [], hasMissing: false, checked: false },
		{ item: shoppingItem('Onions'), notes: ['3', 'The rest is left to buy'], hasMissing: true, checked: false }
	];
	const { rerender } = render(InBasketGroup, { supermarket: 'Albert Heijn', items, onCheckedChange });
	expect(agent.snapshot().map((entry) => [entry.component, entry.label])).toEqual([
		['checkbox', 'Eggs'],
		['text', 'Onions 3 · The rest is left to buy']
	]);
	const result = await agent.act({ steps: [{ ref: 'Eggs', action: 'setChecked', args: [true] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(onCheckedChange).toHaveBeenCalledWith(eggs, true);
	await rerender({ items: [{ item: eggs, notes: [], hasMissing: false, checked: true }] });
	expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('true');
	expect(screen.getByRole('listitem').dataset['done']).toBe('true');
});
