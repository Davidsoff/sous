import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import { recordFollowedLinks } from '../../../../test/follow';
import BasketLinks from './BasketLinks.svelte';

let isApproved = false;
const agent = createAgent({ allow: (step) => !step.confirm || isApproved });
const followed = recordFollowedLinks();
const labels = () => {
	return agent
		.snapshot()
		.filter((entry) => !entry.offPage)
		.map((entry) => entry.label);
};
const albertHeijn = { id: 'albert-heijn' as const, name: 'Albert Heijn' };
const press = (ref: string) => agent.act({ steps: [{ ref, action: 'press' }] });

test('an agent opens each part after a person approves it, and reads which part is next', async () => {
	const onBack = vi.fn(async () => {});
	const onAnswered = vi.fn(async () => {});
	const links = [
		{ url: 'https://www.ah.nl/1', productIds: Array.from({ length: 25 }, (_, index) => String(index)) },
		{ url: 'https://www.ah.nl/2', productIds: ['25'] }
	];
	const onOpen = vi.fn();
	const props = (opened: number[]) => ({ fill: { links, opened, items: [] }, supermarket: albertHeijn, onOpen, onBack, onAnswered });
	const { rerender, unmount } = render(BasketLinks, props([]));
	expect(labels()).toEqual([
		'Next: part 1 of 2. Each part puts its products in your basket.',
		'Open part 1 of 2',
		'Open part 2 of 2',
		'Back to the review'
	]);
	expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Links to your basket' }));
	await press('Back to the review');
	expect(onBack).toHaveBeenCalledTimes(1);
	const refused = await press('Open part 1 of 2');
	expect(refused.ok).toBe(false);
	expect(followed).toEqual([]);

	isApproved = true;
	const link = (name: string) => screen.getByRole('link', { name });
	expect(link('Open part 1 of 2').dataset['agentConfirm']).toBe('Puts 25 products in the basket at Albert Heijn');
	expect(link('Open part 2 of 2').dataset['agentConfirm']).toBe('Puts 1 product in the basket at Albert Heijn');
	expect(link('Open part 1 of 2').getAttribute('target')).toBe('_blank');
	await press('Open part 1 of 2');
	expect(onOpen).toHaveBeenLastCalledWith(1);
	await rerender(props([1]));
	expect(await screen.findByText(/^Next: part 2 of 2\./v)).toBeTruthy();
	expect(screen.getAllByText('Opened')).toHaveLength(1);
	expect(link('Open part 1 of 2').dataset['variant']).toBeUndefined();
	expect(link('Open part 2 of 2').dataset['variant']).toBe('solid');
	await press('Open part 2 of 2');
	expect(onOpen).toHaveBeenLastCalledWith(2);
	await rerender(props([1, 2]));
	expect(await screen.findByText('You opened all 2 parts.')).toBeTruthy();
	expect(followed).toEqual(['https://www.ah.nl/1', 'https://www.ah.nl/2']);
	expect(labels()).toEqual([
		'You opened all 2 parts.',
		'Open part 1 of 2',
		'Open part 2 of 2',
		'Are the products in your basket at Albert Heijn?',
		'Yes, mark as in basket',
		'No, keep on the list'
	]);
	await press('No, keep on the list');
	expect(onAnswered).toHaveBeenCalledTimes(1);

	unmount();
	const one = (opened: number[]) => ({ ...props(opened), fill: { links: links.slice(1), opened, items: [] } });
	const single = render(BasketLinks, one([]));
	expect(screen.getByRole('status').textContent).toBe('Open the link to put the products in your basket at Albert Heijn.');
	expect(screen.getByRole('link', { name: 'Open Albert Heijn' })).toBeTruthy();
	await single.rerender(one([1]));
	expect(await screen.findByText('You opened the link.')).toBeTruthy();
});
