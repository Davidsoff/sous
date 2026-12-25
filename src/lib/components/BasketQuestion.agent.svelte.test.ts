import { render, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, expect, test, vi } from 'vitest';
import BasketQuestion from './BasketQuestion.svelte';

afterEach(() => vi.unstubAllGlobals());

const agent = createAgent({ allow: () => true });

test('an agent reads the question and answers it: "Yes" marks the items, "No" changes nothing', async () => {
	const items = [{ key: 'milk', quantities: ['1%l'], optionalQuantities: [] }];
	const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({}));
	vi.stubGlobal('fetch', fetch);
	const onAnswered = vi.fn(async () => {});
	render(BasketQuestion, { supermarket: { id: 'albert-heijn', name: 'Albert Heijn' }, items, onAnswered });
	expect(agent.snapshot().map((entry) => [entry.component, entry.label])).toEqual([
		['text', 'Are the products in your basket at Albert Heijn?'],
		['button', 'Yes, mark as in basket'],
		['button', 'No, keep on the list']
	]);
	await agent.act({ steps: [{ ref: 'No, keep on the list', action: 'press' }] });
	await waitFor(() => {
		expect(onAnswered).toHaveBeenCalledTimes(1);
	});
	expect(fetch).not.toHaveBeenCalled();
	await agent.act({ steps: [{ ref: 'Yes, mark as in basket', action: 'press' }] });
	await waitFor(() => {
		expect(onAnswered).toHaveBeenCalledTimes(2);
	});
	expect(fetch).toHaveBeenCalledWith('/api/supermarkets/albert-heijn', expect.objectContaining({ method: 'POST' }));
	expect(JSON.parse(fetch.mock.calls[0]?.[1].body as string)).toEqual({ action: 'confirm', items });
});
