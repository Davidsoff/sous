import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, expect, test, vi } from 'vitest';
import type { ReviewItem } from '#lib/cooklang/supermarket.ts';
import { layoutData } from '../../../test-layout-data';
import { shoppingItem } from '../../../../test/fixtures/shopping-item';
import Page from './+page.svelte';

afterEach(() => vi.restoreAllMocks());

const agent = createAgent({ allow: () => true });
const visible = () => agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');

function show(items: ReviewItem[]) {
	const review = { supermarket: { id: 'albert-heijn' as const, name: 'Albert Heijn' }, items };
	render(Page, { data: { ...layoutData(), review }, params: { supermarket: 'albert-heijn' }, form: undefined });
}

const kilos = (value: number) => ({ value: { kind: 'number' as const, value }, unit: 'kg', scalable: true });

test('an agent takes an item out of the fill and puts it back, and reads why it cannot fill the basket', async () => {
	show([
		shoppingItem('Potatoes', { quantities: [kilos(2)], sources: ['Stew'], pantry: '500 g' }),
		shoppingItem('Parmesan', { optionalOnly: true, sources: ['Pasta'] })
	]);
	expect(screen.getByRole('heading', { level: 1, name: 'Fill basket at Albert Heijn' })).toBeTruthy();
	expect(screen.getByText('2 of 2 items selected')).toBeTruthy();
	for (const entry of visible()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(visible().map((entry) => [entry.component, entry.label, entry.row])).toEqual([
		['checkbox', 'Potatoes', '2 kg · For Stew · In pantry: 500 g'],
		['checkbox', 'Parmesan', 'Optional · For Pasta'],
		['button', 'Fill basket', undefined],
		['text', 'No product is chosen yet.', undefined]
	]);
	const box = () => screen.getByRole('checkbox', { name: 'Parmesan' }).getAttribute('aria-checked');
	expect(box()).toBe('true');

	const off = await agent.act({ steps: [{ ref: 'Parmesan', action: 'setChecked', args: [false] }] });
	expect(off.ok, off.error?.message).toBe(true);
	expect(await screen.findByText('1 of 2 items selected')).toBeTruthy();
	expect(box()).toBe('false');
	const on = await agent.act({ steps: [{ ref: 'Parmesan', action: 'setChecked', args: [true] }] });
	expect(on.ok, on.error?.message).toBe(true);
	expect(await screen.findByText('2 of 2 items selected')).toBeTruthy();

	const fill = screen.getByRole('button', { name: 'Fill basket' });
	const reason = () => {
		const id = CSS.escape(fill.getAttribute('aria-describedby') ?? '');
		return document.querySelector(`#${id}`)?.textContent;
	};
	expect(fill.getAttribute('aria-disabled')).toBe('true');
	expect(reason()).toBe('No product is chosen yet.');

	vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
	dispatchEvent(new Event('offline'));
	await waitFor(() => {
		expect(reason()).toBe('You’re offline. Reconnect to fill a basket.');
	});
	expect(fill.getAttribute('aria-disabled')).toBe('true');
});

test('an agent finds the way back when nothing is left to buy', () => {
	show([]);
	expect(screen.getByRole('heading', { name: 'Nothing is left to buy' })).toBeTruthy();
	expect(visible().map((entry) => entry.label)).toEqual(['Open the shopping list']);
	expect(screen.getByRole('link', { name: 'Open the shopping list' }).getAttribute('href')).toBe('/shopping');
});
