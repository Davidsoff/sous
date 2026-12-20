import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import ErrorPage from './+error.svelte';
import { recordFollowedLinks } from '../test/follow';

vi.mock('$app/state', () => ({ page: { status: 404, error: { message: 'Not Found' } } }));

const agent = createAgent();

const followed = recordFollowedLinks();

test('an agent reads why a page is missing and goes back to the recipes', async () => {
	render(ErrorPage);

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(entries.map((entry) => entry.label)).toEqual(['Back to recipes']);
	expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
	expect(screen.getByText('The link may be out of date, or the recipe was renamed or deleted.')).toBeTruthy();
	expect(screen.getByText('Error 404')).toBeTruthy();

	const result = await agent.act({ steps: [{ ref: 'Back to recipes', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/']);
});
