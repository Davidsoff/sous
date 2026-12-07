import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, expect, test } from 'vitest';
import AppShell from './AppShell.svelte';

const agent = createAgent();
const children = createRawSnippet(() => ({ render: () => '<p>Page content</p>' }));

// jsdom can't navigate, so record where a followed link would go instead.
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

test('an agent can read the navigation and go to another section', async () => {
	render(AppShell, {
		pathname: '/plan',
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		sync: { remote: true, lastError: null, pendingChanges: 2, syncing: false },
		children
	});

	const components = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
	for (const entry of components) {
		expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	}
	const labels = components.map((entry) => entry.label);
	for (const label of ['Recipes', 'Plan', 'Shopping', 'Pantry', 'Import', 'Settings', 'New recipe', '2 changes pending']) {
		expect(labels, `${label} is missing from the snapshot`).toContain(label);
	}

	const result = await agent.act({
		steps: [
			{ ref: 'Shopping', action: 'press' },
			{ ref: 'Recipes', action: 'press' },
			{ ref: 'New recipe', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/shopping', '/', '/new']);
});

test('an agent sees only the page in cook mode', () => {
	render(AppShell, {
		pathname: '/cook/Pasta',
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		sync: { remote: true, lastError: null, pendingChanges: 2, syncing: false },
		children
	});
	const labels = agent
		.snapshot()
		.filter((entry) => !entry.offPage)
		.map((entry) => entry.label);
	for (const label of ['Recipes', 'Plan', 'New recipe', '2 changes pending']) expect(labels).not.toContain(label);
});
