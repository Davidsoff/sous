import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import ProductDialog from './ProductDialog.svelte';

const agent = createAgent({ allow: () => true });
const alert = () => screen.getByRole('dialog').querySelector('[role="alert"]')?.textContent;

test('an agent pastes the address of a product, and reads why Sous refused an address', async () => {
	const onChoose = vi
		.fn<(address: string) => Promise<void>>()
		.mockRejectedValueOnce(new Error('This is not the address of a product'))
		.mockResolvedValue();
	const props = $state({ open: true, item: 'Salt', supermarket: 'Albert Heijn', onChoose, finalFocus: () => null });
	render(ProductDialog, props);
	await screen.findByRole('dialog', { name: 'Match Salt with a product' });
	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	expect(entries.map((entry) => [entry.component, entry.label])).toEqual([
		['dialog', 'Match Salt with a product'],
		['input', 'Product address']
	]);
	expect(entries.at(0)?.buttons).toEqual(['Cancel', 'Use this product']);

	const choose = async (address: string) => {
		const result = await agent.act({
			steps: [
				{ ref: 'Product address', action: 'setValue', args: [address] },
				{ ref: 'Match Salt with a product', action: 'press', args: ['Use this product'] }
			]
		});
		expect(result.ok, result.error?.message).toBe(true);
	};
	await choose(' ');
	expect(alert()).toBe('Paste the address of a product.');
	expect(onChoose).not.toHaveBeenCalled();
	await choose('milk');
	expect(alert()).toBe('This is not the address of a product');
	expect(props.open).toBe(true);
	await choose('https://www.ah.nl/producten/product/wi1');
	expect(props.open).toBe(false);
	expect(onChoose.mock.calls).toEqual([['milk'], ['https://www.ah.nl/producten/product/wi1']]);

	props.open = true;
	const input = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Product address' });
	expect(input.value).toBe('');
	expect(alert()).toBeUndefined();
});
