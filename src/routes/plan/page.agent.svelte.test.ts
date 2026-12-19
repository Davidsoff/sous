import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test } from 'vitest';
import Page from './+page.svelte';

const agent = createAgent();

test('an agent reads that the plan of this week opens, with no control to use', () => {
	render(Page);

	expect(agent.snapshot().filter((entry) => !entry.offPage)).toEqual([]);
	expect(screen.getByRole('heading', { level: 1, name: 'Meal plan' })).toBeTruthy();
	expect(screen.getByText("Opening this week's plan…")).toBeTruthy();
});
