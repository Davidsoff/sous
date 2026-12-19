import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import favicon from '#lib/assets/favicon.svg';
import Layout from './+layout.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/shopping') } }));

const agent = createAgent();

// jsdom cannot follow links, so the test records the href of each clicked link.
let followed: string[] = [];
function follow(event: MouseEvent) {
	const link = (event.target as Element).closest('a');
	if (!link) return;
	event.preventDefault();
	followed.push(link.getAttribute('href') ?? '');
}
beforeEach(() => {
	followed = [];
	document.addEventListener('click', follow);
});
afterEach(() => {
	document.removeEventListener('click', follow);
});

test('an agent can read the app shell around the page and go to another section', async () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Page content</p>' }));
	const data = {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: null, lastError: 'Push failed', pendingChanges: 0, syncing: false }
	};
	render(Layout, { data, params: {}, children });

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	const labels = entries.map((entry) => entry.label);
	for (const label of ['Recipes', 'Plan', 'Shopping', 'Pantry', 'New recipe']) expect(labels).toContain(label);

	expect(screen.getByRole('main').textContent).toContain('Page content');
	expect(screen.getByRole('link', { name: 'Shopping' }).getAttribute('aria-current')).toBe('page');
	expect(screen.getByText('Ada Lovelace')).toBeTruthy();
	expect(screen.getByTitle('Push failed').getAttribute('href')).toBe('/settings');
	expect(document.head.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe(favicon);

	const result = await agent.act({ steps: [{ ref: 'Pantry', action: 'press' }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/pantry']);
});
