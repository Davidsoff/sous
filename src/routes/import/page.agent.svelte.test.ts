import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import Page from './+page.svelte';
import type { PageProps } from './$types';
import { draft, pageData } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
	sessionStorage.clear();
});

const agent = createAgent({ allow: () => true });

test('an agent can import a web page with AI, and paste text', async () => {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(draft));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined } as unknown as PageProps);

	// "closed" is the bridge's note that lists the closed tabs (Text, Photos); it never has a label.
	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Import from', 'Web address', 'Use AI', 'Import page']) expect(labels).toContain(label);
	expect(labels).not.toContain('Import to Sous');
	expect(agent.snapshot().at(-1)).toMatchObject({ component: 'closed', closed: ['Text', 'Photos'] });

	const page = await agent.act({
		steps: [
			{ ref: 'Web address', action: 'setValue', args: ['https://recipes.example/pie'] },
			{ ref: 'Use AI', action: 'setChecked', args: [true] },
			{ ref: 'Import page', action: 'press' }
		]
	});
	expect(page.ok, page.error?.message).toBe(true);
	await vi.waitFor(() => expect(kit.navigate).toHaveBeenCalledWith('/new?draft=1', { replaceState: false }));
	expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ url: 'https://recipes.example/pie', ai: true });
	expect(JSON.parse(sessionStorage.getItem('sous:import-draft') ?? 'null')).toEqual(draft);

	const text = await agent.act({
		steps: [
			{ ref: 'Import from', action: 'setValue', args: ['Text'] },
			{ ref: 'Recipe text', action: 'setValue', args: ['Apple pie. 3 apples.'] },
			{ ref: 'Import text', action: 'press' }
		]
	});
	expect(text.ok, text.error?.message).toBe(true);
	await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
	expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toEqual({ text: 'Apple pie. 3 apples.' });
});
