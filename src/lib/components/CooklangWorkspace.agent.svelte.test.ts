import { render, screen, waitFor } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, expect, test, vi } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import CooklangWorkspace from './CooklangWorkspace.svelte';

afterEach(() => vi.unstubAllGlobals());

const agent = createAgent({ allow: () => true });

test('an agent can write Cooklang, insert an ingredient and see the preview', async () => {
	const fetch = vi.fn(async (_url: string, init: RequestInit) => {
		const { text } = JSON.parse(init.body as string) as { text: string };
		return Response.json(parseRecipe(text));
	});
	vi.stubGlobal('fetch', fetch);
	const props = $state({
		text: '',
		title: 'Tea',
		parsed: parseRecipe(''),
		onTextChange: (value: string) => {
			props.text = value;
		}
	});
	render(CooklangWorkspace, props);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Editor view', 'Insert Cooklang', 'Cooklang']) expect(labels).toContain(label);

	const result = await agent.act({
		steps: [
			{ ref: 'Cooklang', action: 'setValue', args: ['Brew the tea. '] },
			{ ref: 'Insert Cooklang', action: 'press', args: ['Ingredient'] },
			{ ref: 'Editor view', action: 'setValue', args: ['preview'] }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(props.text).toMatch(/^Brew the tea\. @/v);
	await waitFor(() => {
		expect(fetch).toHaveBeenCalledWith('/api/preview', expect.objectContaining({ body: JSON.stringify({ text: props.text }) }));
	});
	expect(screen.getByRole('tab', { name: 'Preview' }).getAttribute('aria-selected')).toBe('true');
	expect(screen.getByRole('region', { name: 'Preview' }).textContent).toContain('Tea');
});
