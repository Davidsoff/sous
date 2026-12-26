import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import type { Product } from '#lib/cooklang/supermarket.ts';
import ProductDialog from './ProductDialog.svelte';

const user = userEvent.setup();
const agent = createAgent({ allow: () => true });
const alert = () => screen.getByRole('dialog').querySelector('[role="alert"]')?.textContent;

test('an agent pastes the address of a product, and reads why Sous refused an address', async () => {
	const onChoose = vi
		.fn<(address: string) => Promise<void>>()
		.mockRejectedValueOnce(new Error('This is not the address of a product'))
		.mockResolvedValue();
	const props = $state({
		open: true,
		item: 'Salt',
		supermarket: 'Albert Heijn',
		onSearch: vi.fn(),
		onAccept: vi.fn(),
		onChoose,
		finalFocus: () => null
	});
	render(ProductDialog, props);
	await screen.findByRole('dialog', { name: 'Match Salt with a product' });
	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	expect(entries.map((entry) => [entry.component, entry.label])).toEqual([
		['dialog', 'Match Salt with a product'],
		['input', 'Search words'],
		['button', 'Find products'],
		['input', 'Product address']
	]);
	expect(entries.at(0)?.buttons).toEqual(['Find products', 'Cancel', 'Use this product']);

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

test('an agent searches with other words and uses a result', async () => {
	const salt = { id: '1', name: 'AH zout', packSize: '500 g' };
	const onSearch = vi
		.fn<(words: string) => Promise<Product[]>>()
		.mockRejectedValueOnce(new Error('No file'))
		.mockResolvedValueOnce([])
		.mockResolvedValue([salt]);
	const onAccept = vi.fn<(product: Product) => Promise<void>>().mockRejectedValueOnce(new Error('Gone')).mockResolvedValue();
	const props = $state({
		open: true,
		item: 'Salt',
		supermarket: 'Albert Heijn',
		onSearch,
		onAccept,
		onChoose: vi.fn(),
		finalFocus: () => null
	});
	render(ProductDialog, props);
	const words = await screen.findByRole<HTMLInputElement>('searchbox', { name: 'Search words' });
	expect(words.value).toBe('Salt');
	const press = async (ref: string) => {
		const result = await agent.act({ steps: [{ ref, action: 'press' }] });
		expect(result.ok, result.error?.message).toBe(true);
	};
	const search = async (value: string) => {
		const result = await agent.act({ steps: [{ ref: 'Search words', action: 'setValue', args: [value] }] });
		expect(result.ok, result.error?.message).toBe(true);
		await press('Find products');
	};
	await search(' ');
	await waitFor(() => {
		expect(alert()).toBe('Type the words to search for.');
	});
	expect(onSearch).not.toHaveBeenCalled();
	await search('zout');
	await waitFor(() => {
		expect(alert()).toBe('No file');
	});
	expect(screen.queryByText('Searching…')).toBeNull();
	await search('zou');
	const none = 'No product has all these words in its name. Try other words.';
	expect(await screen.findByText(none)).toBeTruthy();
	expect(alert()).toBeUndefined();
	expect(agent.snapshot().map((entry) => entry.label)).toContain(none);
	await search('zout');
	await screen.findByRole('group', { name: 'Search results' });
	expect(screen.queryByText(none)).toBeNull();
	expect(onSearch.mock.calls).toEqual([['zout'], ['zou'], ['zout']]);

	const use = 'Use AH zout 500 g';
	expect(agent.snapshot().find((entry) => entry.component === 'dialog')?.buttons).toContain(use);
	await user.click(screen.getByRole('button', { name: use }));
	await waitFor(() => {
		expect(alert()).toBe('Gone');
	});
	expect(props.open).toBe(true);
	await user.click(screen.getByRole('button', { name: use }));
	await waitFor(() => {
		expect(props.open).toBe(false);
	});
	expect(onAccept.mock.calls).toEqual([[salt], [salt]]);

	props.open = true;
	const again = await screen.findByRole<HTMLInputElement>('searchbox', { name: 'Search words' });
	expect(again.value).toBe('Salt');
	expect(screen.queryByRole('group', { name: 'Search results' })).toBeNull();
});
