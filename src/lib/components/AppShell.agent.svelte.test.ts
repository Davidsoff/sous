import { render, screen, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import AppShell from './AppShell.svelte';
import { currentWeek, localIsoDate } from '../ui/plan';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();
const soup = { title: 'Pea Soup', path: 'Pea Soup', image: null, found: true, quantity: null, recipeServings: 4 };
const day = { date: localIsoDate(), dinner: { servings: 3 }, meals: [{ label: 'Dinner', entries: [soup] }] };
const shared = {
	user: { name: 'Ada Lovelace', email: 'ada@example.com' },
	sync: { remote: true, lastError: null, pendingChanges: 2, syncing: false },
	currentWeeks: { weeks: [{ week: currentWeek(), days: [day] }], error: null },
	today: localIsoDate()
};
const children = createRawSnippet(() => ({ render: () => '<p>Page content</p>' }));

const followed = recordFollowedLinks();

test('an agent can read the navigation and go to another section', async () => {
	const view = render(AppShell, {
		pathname: '/plan',
		...shared,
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

	// The plan page shows the week itself.
	const rail = () => screen.queryByRole('complementary', { name: 'This week' });
	expect(rail()).toBeNull();

	const nav = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
	expect(nav.map((link) => [link.textContent.trim(), link.getAttribute('href'), link.getAttribute('aria-current')])).toEqual([
		['Recipes', '/', null],
		['Plan', '/plan', 'page'],
		['Shopping', '/shopping', null],
		['Pantry', '/pantry', null],
		['Import', '/import', null],
		['Settings', '/settings', null]
	]);
	expect(screen.getByRole('link', { name: 'New recipe' }).getAttribute('href')).toBe('/new');
	expect(screen.getByText('AL').getAttribute('aria-hidden')).toBe('true');
	expect(screen.getByText('Ada Lovelace').parentElement?.getAttribute('title')).toBe('ada@example.com');
	const home = screen.getByRole('link', { name: 'Sous' });
	expect(home.getAttribute('href')).toBe('/');
	expect(home.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
	const skip = screen.getByRole('link', { name: 'Skip to content' });
	expect(skip.getAttribute('href')).toBe('#main');
	const main = screen.getByRole('main');
	expect([main.id, main.getAttribute('tabindex')]).toEqual(['main', '-1']);
	expect(within(main).getByText('Page content')).toBeTruthy();
	expect(Object.hasOwn(screen.getByRole('banner').dataset, 'printHide')).toBe(true);
	expect(Object.hasOwn(skip.dataset, 'printHide')).toBe(true);
	expect(Object.hasOwn(main.dataset, 'printHide')).toBe(false);

	const result = await agent.act({
		steps: [
			{ ref: 'Shopping', action: 'press' },
			{ ref: 'Recipes', action: 'press' },
			{ ref: 'New recipe', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/shopping', '/', '/new']);

	await view.rerender({ pathname: '/' });
	expect(rail()?.dataset['place']).toBe('always');
	expect(agent.snapshot().some((entry) => entry.label === 'Cook for 3: Pea Soup')).toBe(true);

	await view.rerender({ pathname: '/recipes/Pasta' });
	expect(rail()?.dataset['place']).toBe('wide');
	expect(screen.getByRole('link', { name: 'Recipes' }).getAttribute('aria-current')).toBe('true');
	expect(screen.getByRole('link', { name: 'Plan' }).hasAttribute('aria-current')).toBe(false);
});

test('an agent sees only the page in cook mode', async () => {
	const view = render(AppShell, {
		pathname: '/cook/Pasta',
		...shared,
		children
	});
	const labels = agent
		.snapshot()
		.filter((entry) => !entry.offPage)
		.map((entry) => entry.label);
	for (const label of ['Recipes', 'Plan', 'New recipe', '2 changes pending', 'Cook for 3: Pea Soup']) expect(labels).not.toContain(label);
	expect(screen.queryByRole('banner')).toBeNull();
	expect(screen.queryByRole('link', { name: 'Skip to content' })).toBeNull();
	expect(Object.hasOwn(screen.getByRole('main').dataset, 'bare')).toBe(true);
	expect(within(screen.getByRole('main')).getByText('Page content')).toBeTruthy();

	await view.rerender({ pathname: '/recipes/Pasta' });
	expect(screen.getByRole('banner')).toBeTruthy();
	expect(Object.hasOwn(screen.getByRole('main').dataset, 'bare')).toBe(false);
});
