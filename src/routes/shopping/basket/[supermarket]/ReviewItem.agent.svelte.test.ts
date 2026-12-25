import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import type { Product } from '#lib/cooklang/supermarket.ts';
import type { ProductPacks } from '#lib/ui/basket.ts';
import { reviewItem } from '../../../../test/fixtures/shopping-item';
import ReviewItem from './ReviewItem.svelte';

const agent = createAgent({ allow: () => true });
const labels = () => {
	return agent
		.snapshot()
		.filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed')
		.map((entry) => [entry.component, entry.label]);
};

test('an agent selects a new item without notes, chooses a product and sets the pack count', async () => {
	const props = $state({
		item: reviewItem('Salt'),
		selected: false,
		packs: undefined as ProductPacks | undefined,
		supermarket: 'Albert Heijn',
		onToggle: vi.fn(),
		onPackCount: vi.fn(),
		onChoose: vi.fn(),
		onAccept: vi.fn<(product: Product) => Promise<void>>(async () => {}),
		onNeverHere: vi.fn()
	});
	render(ReviewItem, props);
	expect(labels()).toEqual([
		['checkbox', 'Salt'],
		['button', 'Choose product for Salt'],
		['menu', 'Actions for Salt']
	]);
	const result = await agent.act({
		steps: [
			{ ref: 'Salt', action: 'setChecked', args: [true] },
			{ ref: 'Choose product for Salt', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(props.onToggle).toHaveBeenCalledTimes(1);
	expect(props.onChoose).toHaveBeenCalledTimes(1);

	props.item = reviewItem('Salt', { product: { id: '1', name: 'AH zout', packSize: '500 g' } });
	await screen.findByText('500 g');
	// A deselected item has a product, but no packs.
	expect(screen.queryByRole('textbox')).toBeNull();
	props.packs = { id: 'packs', productId: '1', count: 1, needsCheck: false, items: ['Salt'] };
	await screen.findByRole('textbox');
	expect(screen.getByText('AH zout')).toBeTruthy();
	expect(labels()).toEqual([
		['checkbox', 'Salt'],
		['number-input', 'Packs for Salt'],
		['button', 'Change product for Salt'],
		['menu', 'Actions for Salt']
	]);
	const packs = await agent.act({ steps: [{ ref: 'Packs for Salt', action: 'setValue', args: [3] }] });
	expect(packs.ok, packs.error?.message).toBe(true);
	expect(props.onPackCount).toHaveBeenLastCalledWith('packs', 3);
});

test('an agent accepts a proposal, and reads that the old product is gone', async () => {
	const proposals = [
		{ id: '1', name: 'AH zout', packSize: '500 g', price: 0.39 },
		{ id: '2', name: 'AH zeezout', packSize: '1 kg' }
	];
	const onAccept = vi.fn<(product: Product) => Promise<void>>(async () => {});
	render(ReviewItem, {
		item: reviewItem('Salt', { proposals, goneProduct: 'AH tafelzout' }),
		selected: true,
		packs: undefined,
		supermarket: 'Albert Heijn',
		onToggle: vi.fn(),
		onPackCount: vi.fn(),
		onChoose: vi.fn(),
		onAccept,
		onNeverHere: vi.fn()
	});
	expect(labels()).toEqual([
		['checkbox', 'Salt'],
		['button', 'Use AH zout 500 g · €0.39 for Salt'],
		['button', 'Use AH zeezout 1 kg for Salt'],
		['button', 'Choose product for Salt'],
		['menu', 'Actions for Salt']
	]);
	expect(screen.getByRole('group', { name: 'Proposed products for Salt' })).toBeTruthy();
	expect(screen.getByText('Albert Heijn no longer lists AH tafelzout. Choose a different product.')).toBeTruthy();
	const result = await agent.act({ steps: [{ ref: 'Use AH zeezout 1 kg for Salt', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(onAccept.mock.calls).toEqual([[proposals[1]]]);
});
