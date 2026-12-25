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
const press = (ref: string) => agent.act({ steps: [{ ref, action: 'press' }] });

test('an agent opens each part after a person approves it, and reads which part is next', async () => {
	const onBack = vi.fn(async () => {});
	const links = [
		{ url: 'https://www.ah.nl/1', productCount: 25 },
		{ url: 'https://www.ah.nl/2', productCount: 1 }
	];
	const { unmount } = render(BasketLinks, { links, supermarket: 'Albert Heijn', onBack });
	expect(labels()).toEqual([
		'Next: part 1 of 2. Each part puts its products in your basket.',
		'Open part 1 of 2',
		'Open part 2 of 2',
		'Back to the review'
	]);
	expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Links to your basket' }));
	const refused = await press('Open part 1 of 2');
	expect(refused.ok).toBe(false);
	expect(followed).toEqual([]);

	isApproved = true;
	const link = (name: string) => screen.getByRole('link', { name });
	expect(link('Open part 1 of 2').dataset['agentConfirm']).toBe('Puts 25 products in the basket at Albert Heijn');
	expect(link('Open part 2 of 2').dataset['agentConfirm']).toBe('Puts 1 product in the basket at Albert Heijn');
	expect(link('Open part 1 of 2').getAttribute('target')).toBe('_blank');
	await press('Open part 1 of 2');
	expect(await screen.findByText(/^Next: part 2 of 2\./v)).toBeTruthy();
	expect(screen.getAllByText('Opened')).toHaveLength(1);
	expect(link('Open part 1 of 2').dataset['variant']).toBeUndefined();
	expect(link('Open part 2 of 2').dataset['variant']).toBe('solid');
	await press('Open part 2 of 2');
	expect(await screen.findByText('You opened all 2 parts.')).toBeTruthy();
	expect(followed).toEqual(['https://www.ah.nl/1', 'https://www.ah.nl/2']);
	await press('Back to the review');
	expect(onBack).toHaveBeenCalledTimes(1);

	unmount();
	render(BasketLinks, { links: links.slice(1), supermarket: 'Albert Heijn', onBack });
	expect(screen.getByRole('status').textContent).toBe('Open the link to put the products in your basket at Albert Heijn.');
	await press('Open Albert Heijn');
	expect(await screen.findByText('You opened the link.')).toBeTruthy();
});
