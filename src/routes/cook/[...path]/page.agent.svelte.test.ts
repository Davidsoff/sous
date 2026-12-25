import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	toast.dismiss();
});

const agent = createAgent({ allow: () => true });

const text = `---
title: Rice
servings: 2
---
Rinse @rice{200%g}.

Simmer with @water{400%ml} for ~{12%minutes}.

Rest for ~{5%minutes}.
`;
const parsed = parseRecipe(text);
const data = {
	user: { name: 'Ada', email: 'ada@example.com' },
	aiEnabled: false,
	sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
	currentWeeks: { weeks: [], error: null },
	today: '2026-12-24',
	path: 'Rice',
	parsed,
	summary: {
		path: 'Rice',
		name: 'Rice',
		folder: '',
		title: 'Rice',
		description: null,
		tags: [],
		image: null,
		servings: 2,
		totalTime: null,
		course: null,
		cuisine: null,
		ingredients: [],
		hasErrors: false
	},
	servings: null
} as PageProps['data'];

test('an agent can step through the recipe and start a timer', async () => {
	vi.stubGlobal('Notification', undefined);
	render(OverlayHost);
	render(Page, { data, params: { path: 'Rice' }, form: undefined });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['All steps', 'Exit cook mode', 'Previous', 'Next', '200 g rice', '400 ml water']) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: '200 g rice', action: 'toggle' },
			{ ref: 'Next', action: 'press' },
			{ ref: 'Start 12 min', action: 'press' },
			{ ref: 'All steps', action: 'press', args: ['Step 3'] }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(screen.getByText('Step 3 of 3')).toBeTruthy();
	const rice = screen.getByRole('checkbox', { name: '200 g rice' });
	expect(rice.getAttribute('aria-checked')).toBe('true');
	expect(rice.closest('li')?.hasAttribute('data-ready')).toBe(true);
	expect(screen.getByText('12 min (step 2)')).toBeTruthy();

	const tray = agent
		.snapshot()
		.filter((entry) => !entry.offPage)
		.map((entry) => entry.label);
	for (const label of ['Pause 12 min (step 2)', 'Add 1 minute to 12 min (step 2)', 'Dismiss 12 min (step 2)'])
		expect(tray).toContain(label);
	const dismiss = await agent.act({ steps: [{ ref: 'Dismiss 12 min (step 2)', action: 'press' }] });
	expect(dismiss.ok, dismiss.error?.message).toBe(true);
	expect(screen.queryByText('12 min (step 2)')).toBeNull();
});
