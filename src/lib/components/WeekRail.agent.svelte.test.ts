import { render, screen, within } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import WeekRail from './WeekRail.svelte';
import { recordFollowedLinks } from '../../test/follow';

const agent = createAgent();
const followed = recordFollowedLinks();

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24, 12) });
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

function dish(title: string, path: string | null = title, isFound = true) {
	return { title, path, found: isFound, image: path === null ? null : `/images/${path}.jpg`, quantity: null, recipeServings: 4 };
}

function day(date: string, entries: ReturnType<typeof dish>[] = [], servings: number | null = 3) {
	return { date, dinner: { servings }, meals: entries.length > 0 ? [{ label: 'Dinner', entries }] : [] };
}

const thursday = [dish('takeaway sushi', null), dish('Spaghetti'), dish('Greek Salad'), dish('Deleted Stew', 'Deleted Stew', false)];

const weeks = [
	{ week: '2026-W52', days: [day('2026-12-23', [dish('Pea Soup')]), day('2026-12-24', thursday), day('2026-12-25')] },
	{ week: '2026-W53', days: [day('2026-12-28', [dish('Baked Ziti')], null)] }
];

const labels = () => agent.snapshot().map((entry) => entry.label);

test('an agent can read the week, open a dish and start to cook', async () => {
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);
	// The clock of the server is a day behind the clock of the browser.
	const view = render(WeekRail, { currentWeeks: { weeks, error: null }, today: '2026-12-23', place: 'always' });
	const rail = screen.getByRole('complementary', { name: 'This week' });
	expect(Object.hasOwn(rail.dataset, 'printHide')).toBe(true);

	expect(labels()).toEqual([
		'Wednesday 23 December, open the week menu',
		'Open Pea Soup on Wednesday',
		'Today, Thursday 24 December, open the week menu',
		'Open Spaghetti on Thursday',
		'Open Greek Salad on Thursday',
		'Cook for 3: Spaghetti',
		'Friday 25 December, open the week menu'
	]);
	// An agent does not see plain text, but the row of the day has it.
	const rows = agent.snapshot().map((entry) => String(entry.row));
	expect(rows.at(2)).toMatch(/takeaway sushi.*Deleted Stew/v);
	expect(rows.at(6)).toContain('Nothing planned');

	const today = screen.getByRole('link', { name: /^Today/v });
	expect(today.getAttribute('aria-current')).toBe('date');
	expect(today.querySelector('[aria-hidden]')?.textContent.trim()).toBe('Thu 24');
	expect(rail.querySelectorAll('[aria-current]')).toHaveLength(1);
	expect(Array.from(rail.querySelectorAll('img'), (photo) => photo.getAttribute('src'))).toEqual(['/images/Spaghetti.jpg']);
	expect(within(rail).getByText('Deleted Stew').closest('a')).toBeNull();
	expect(within(rail).getByText('takeaway sushi').closest('a')).toBeNull();

	const result = await agent.act({
		steps: [
			{ ref: 'Open Pea Soup on Wednesday', action: 'press' },
			{ ref: 'Cook for 3: Spaghetti', action: 'press' },
			{ ref: 'Friday 25 December', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(followed).toEqual(['/recipes/Pea%20Soup', '/cook/Spaghetti?servings=3', '/plan/2026-W52']);

	// A tab that was open since last week shows the day of the browser when the user comes back to it.
	vi.setSystemTime(new Date(2026, 11, 28, 9));
	document.dispatchEvent(new Event('visibilitychange'));
	await vi.waitFor(() => {
		expect(labels()).toContain('Cook: Baked Ziti');
	});

	// New page data from the server also makes the rail read the clock of the browser again.
	vi.setSystemTime(new Date(2026, 11, 24, 12));
	await view.rerender({ today: '2026-12-25' });
	expect(labels()).toContain('Cook for 3: Spaghetti');

	await view.rerender({ currentWeeks: { weeks: [], error: 'The week menu cannot be read: EISDIR' } });
	expect(rail.textContent).toContain('The week menu cannot be read: EISDIR');
	expect(labels()).toEqual([]);
	expect(fetch).not.toHaveBeenCalled();
});

test('a tab that is open since last week loads the new week, and says why when it cannot', async () => {
	const [lastWeek, thisWeek] = weeks as [(typeof weeks)[0], (typeof weeks)[1]];
	const fetch = vi.fn(async () => Response.json({ weeks: [lastWeek], error: null }));
	vi.stubGlobal('fetch', fetch);
	const view = render(WeekRail, { currentWeeks: { weeks: [lastWeek], error: null }, today: '2026-12-24', place: 'always' });
	const rail = screen.getByRole('complementary', { name: 'This week' });
	const returnToTab = () => {
		document.dispatchEvent(new Event('visibilitychange'));
	};
	returnToTab();
	expect(fetch).not.toHaveBeenCalled();

	// The rail never loads the page data, because SvelteKit reloads the page when that fails.
	vi.setSystemTime(new Date(2026, 11, 28, 9));
	const answer = Promise.withResolvers<Response>();
	fetch.mockReturnValueOnce(answer.promise);
	returnToTab();
	await vi.waitFor(() => {
		expect(rail.textContent).toContain('Loading this week’s plan…');
	});
	returnToTab();
	expect(fetch).toHaveBeenCalledTimes(1);
	answer.reject(new TypeError('Failed to fetch'));
	const problem = await screen.findByRole('note', { name: 'Couldn’t read this week’s plan' });
	expect(problem.textContent).toContain('Couldn’t reach Sous.');
	expect(labels()).toEqual([]);

	// Back online, but the clock of the server is behind.
	dispatchEvent(new Event('online'));
	await vi.waitFor(() => {
		expect(rail.textContent).toContain('This device says that today is Monday 28 December, but the server is in a different week.');
	});
	expect(fetch).toHaveBeenCalledTimes(2);

	fetch.mockResolvedValueOnce(Response.json({ weeks: [thisWeek], error: null }));
	returnToTab();
	await vi.waitFor(() => {
		expect(labels()).toContain('Cook: Baked Ziti');
	});
	expect(rail.textContent).not.toMatch(/Loading|Couldn’t/v);
	expect(fetch).toHaveBeenCalledTimes(3);
	expect(fetch).toHaveBeenLastCalledWith('/api/plan', expect.anything());

	// New page data replaces the weeks that the rail loaded.
	await view.rerender({ currentWeeks: { weeks: [], error: 'The week menu cannot be read: EISDIR' } });
	expect(rail.textContent).toContain('EISDIR');
});
