import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import { UNIT_STORAGE_KEY } from '#lib/ui/recipe-page.ts';
import Page from './+page.svelte';
import { householdView, pageData, pantryView } from './fixtures';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
	localStorage.clear();
});

const agent = createAgent({ allow: () => true });

test('an agent can edit and save the aisles, choose default units and sync', async () => {
	const text = '[Produce]\ntomato\n[Dairy]\nmilk\n';
	const fetch = vi.fn(async (url: string) => {
		return Response.json(
			url === '/api/sync' ? { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false } : pantryView(text, 2)
		);
	});
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Aisle list', 'Save aisles', 'Sync now', 'Default units']) expect(labels).toContain(label);

	const result = await agent.act({
		steps: [
			{ ref: 'Aisle list', action: 'setValue', args: [text] },
			{ ref: 'Save aisles', action: 'press' },
			{ ref: 'Default units', action: 'setValue', args: ['Metric'] },
			{ ref: 'Sync now', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	await screen.findByText('Saved 2 aisles');
	await screen.findByText('Synced');
	expect(fetch).toHaveBeenCalledWith(
		'/api/pantry',
		expect.objectContaining({ method: 'POST', body: JSON.stringify({ action: 'aisles', text }) })
	);
	expect(fetch).toHaveBeenCalledWith('/api/sync', expect.objectContaining({ method: 'POST' }));
	expect(localStorage.getItem(UNIT_STORAGE_KEY)).toBe('metric');
	expect(kit.refresh).toHaveBeenCalled();
});

test('an agent can turn on Prefer organic', async () => {
	const fetch = vi.fn(async () => Response.json(householdView('show')));
	vi.stubGlobal('fetch', fetch);
	render(Page, { data: pageData(), params: {}, form: undefined });
	const result = await agent.act({ steps: [{ ref: 'Prefer organic', action: 'setChecked', args: [true] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(fetch).toHaveBeenCalledWith(
		'/api/settings',
		expect.objectContaining({ body: JSON.stringify({ action: 'set-prefer-organic', on: true }) })
	);
});

test('an agent can turn on pantry subtraction for the household', async () => {
	const fetch = vi.fn(async () => Response.json(householdView('subtract')));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toContain('Pantry subtraction');

	const result = await agent.act({ steps: [{ ref: 'Pantry subtraction', action: 'toggle' }] });
	expect(result.ok, result.error?.message).toBe(true);
	await screen.findByText('Pantry subtraction is on');
	expect(fetch).toHaveBeenCalledWith(
		'/api/settings',
		expect.objectContaining({ method: 'POST', body: JSON.stringify({ action: 'set-pantry-subtraction', mode: 'subtract' }) })
	);
	expect(kit.refresh).toHaveBeenCalled();
});

function labels() {
	return agent.snapshot().map((entry) => entry.label);
}

test('the Picnic account shows while Picnic is on, and also while it is off but connected', async () => {
	const { rerender } = render(Page, { data: pageData(), params: {}, form: undefined });
	expect(labels()).not.toContain('Connect Picnic');
	const settings = { pantrySubtraction: 'show' as const, preferOrganic: false, supermarkets: ['picnic' as const] };
	await rerender({ data: pageData({ household: { settings, error: null } }) });
	expect(labels()).toContain('Connect Picnic');
	await rerender({ data: pageData({ picnic: { state: 'connected', problem: null, blockedUntil: null } }) });
	expect(labels()).toContain('Disconnect');
});

test('an agent can turn on a supermarket for the household', async () => {
	const fetch = vi.fn(async () => Response.json(householdView('show')));
	vi.stubGlobal('fetch', fetch);
	render(OverlayHost);
	render(Page, { data: pageData(), params: {}, form: undefined });

	const result = await agent.act({ steps: [{ ref: 'Albert Heijn', action: 'toggle' }] });
	expect(result.ok, result.error?.message).toBe(true);
	await screen.findByText('Albert Heijn is on');
	expect(fetch).toHaveBeenCalledWith(
		'/api/settings',
		expect.objectContaining({
			method: 'POST',
			body: JSON.stringify({ action: 'set-supermarket', supermarket: 'albert-heijn', on: true })
		})
	);
	expect(kit.refresh).toHaveBeenCalled();
});
