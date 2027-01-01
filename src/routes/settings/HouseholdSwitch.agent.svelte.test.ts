import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { toast } from '@ui-sdk/svelte/toast';
import { afterEach, expect, test, vi } from 'vitest';
import HouseholdSwitch from './HouseholdSwitch.svelte';

const kit = vi.hoisted(() => ({ refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);
afterEach(() => {
	vi.unstubAllGlobals();
	toast.dismiss();
});

const agent = createAgent({ allow: () => true });

test('an agent reads a household setting and changes it', async () => {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({}));
	vi.stubGlobal('fetch', fetch);
	render(HouseholdSwitch, {
		label: 'Lights',
		description: 'In the kitchen.',
		on: true,
		failure: 'Couldn’t change the lights',
		change: (isOn: boolean) => ({ lights: isOn })
	});
	expect(agent.snapshot().map((entry) => [entry.component, entry.label, entry['checked']])).toEqual([['switch', 'Lights', true]]);
	const result = await agent.act({ steps: [{ ref: 'Lights', action: 'toggle' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/settings', expect.objectContaining({ body: JSON.stringify({ lights: false }) }));
});
