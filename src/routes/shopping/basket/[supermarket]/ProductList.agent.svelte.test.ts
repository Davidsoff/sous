import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import ProductListHost from '../../../../test/fixtures/ProductListHost.svelte';

const agent = createAgent({ allow: () => true });

test('an agent reads the pack size and the price of each product in the row of the shopping item, and uses one', async () => {
	const products = [
		{ id: '1', name: 'AH zout', packSize: '500 g', price: 0.39 },
		{ id: '2', name: 'AH zeezout', packSize: null }
	];
	const onUse = vi.fn();
	render(ProductListHost, { products, onUse });
	expect(screen.getByRole('group', { name: 'Proposed products for Salt' })).toBeTruthy();
	expect(agent.snapshot().map((entry) => [entry.component, entry.label, entry.row])).toEqual([
		['button', 'Use AH zout', 'Salt AH zout 500 g · €0.39 AH zeezout Use AH zeezout'],
		['button', 'Use AH zeezout', 'Salt AH zout 500 g · €0.39 Use AH zout AH zeezout']
	]);
	const result = await agent.act({ steps: [{ ref: 'Use AH zeezout', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(onUse.mock.calls).toEqual([[products[1]]]);
});
