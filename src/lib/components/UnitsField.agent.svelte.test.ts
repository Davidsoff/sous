import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { beforeEach, expect, test } from 'vitest';
import { UNIT_STORAGE_KEY } from '../ui/recipe-page';
import UnitsField from './UnitsField.svelte';

const agent = createAgent({ allow: () => true });
beforeEach(() => {
	localStorage.clear();
});

test('an agent can choose the units', async () => {
	render(UnitsField, { label: 'Default units' });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toContain('Default units');

	const result = await agent.act({ steps: [{ ref: 'Default units', action: 'setValue', args: ['Imperial'] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(localStorage.getItem(UNIT_STORAGE_KEY)).toBe('imperial');
});
