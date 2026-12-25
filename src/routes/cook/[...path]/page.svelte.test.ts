import { fireEvent, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { OverlayHost } from '@ui-sdk/svelte/overlays';
import { toast } from '@ui-sdk/svelte/toast';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import Page from './+page.svelte';
import type { PageProps } from './$types';

const kit = vi.hoisted(() => ({ navigate: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }));
vi.mock('#lib/ui/kit.ts', () => kit);

const text = `---
title: Pasta Bake
servings: 2
---
== Sauce ==
Fry @onion{1} in @olive oil{2%tbsp}.

Add @tomatoes{400%g} and simmer for ~sauce{10%minutes}.

== Pasta ==
Boil @pasta{200%g} for ~{8%minutes}.

> Save some pasta water.

Stir the @pasta into the sauce with ~{a little} @olive oil.
`;

function pageData(source = text, servings: number | null = null): PageProps['data'] {
	const parsed = parseRecipe(source);
	return {
		user: { name: 'Ada', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		currentWeeks: { weeks: [], error: null },
		today: '2026-12-24',
		path: 'Mains/Pasta Bake',
		parsed,
		summary: {
			path: 'Mains/Pasta Bake',
			name: 'Pasta Bake',
			folder: 'Mains',
			title: parsed.meta.title ?? 'Pasta Bake',
			description: null,
			tags: [],
			image: null,
			servings: parsed.meta.servings,
			totalTime: null,
			course: null,
			cuisine: null,
			ingredients: [],
			hasErrors: false
		},
		servings
	};
}

function show(data = pageData()) {
	render(OverlayHost);
	return render(Page, { data, params: { path: data.path }, form: undefined });
}

const stage = () => within(screen.getByRole('region', { name: 'Current step' }));
const stepLabel = () => stage().getByText(/^Step \d+ of \d+$/v).textContent;

function currentIngredients() {
	return [...document.querySelectorAll('[data-current]')].map((li) => li.querySelector('.name')?.textContent);
}

interface Wake {
	request: ReturnType<typeof vi.fn>;
	sentinel: { released: boolean; release: ReturnType<typeof vi.fn> };
}

const noop = async () => {};

function stubBrowser(permission: NotificationPermission | null = 'default') {
	const shown: string[] = [];
	const wake: Wake = {
		sentinel: {
			released: false,
			release: vi.fn(async () => {
				wake.sentinel.released = true;
			})
		},
		request: vi.fn(async () => wake.sentinel)
	};
	Object.defineProperty(navigator, 'wakeLock', { value: { request: wake.request }, configurable: true });
	const didVibrate = vi.fn(() => true);
	Object.defineProperty(navigator, 'vibrate', { value: didVibrate, configurable: true });
	const requestPermission = vi.fn(async () => 'granted' as const);
	if (permission) {
		const Api = vi.fn(function (title: string) {
			shown.push(title);
		});
		Object.assign(Api, { permission, requestPermission });
		vi.stubGlobal('Notification', Api);
	} else {
		vi.stubGlobal('Notification', undefined);
	}
	const start = vi.fn();
	class Audio {
		currentTime = 0;
		destination = {};
		createOscillator = () => {
			return {
				frequency: { value: 0 },
				connect: vi.fn(),
				start,
				stop: vi.fn(),
				onended: null,
				addEventListener: vi.fn()
			};
		};
		createGain = () => ({ gain: { value: 0 }, connect: vi.fn() });
		close = vi.fn(noop);
	}
	vi.stubGlobal('AudioContext', Audio);
	return { shown, wake, didVibrate, requestPermission, beep: start };
}

let browser: ReturnType<typeof stubBrowser>;
beforeEach(() => {
	localStorage.clear();
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => Response.json({}))
	);
	browser = stubBrowser();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	vi.useRealTimers();
	toast.dismiss();
	delete (navigator as { wakeLock?: unknown }).wakeLock;
	delete (navigator as { vibrate?: unknown }).vibrate;
});

describe('cook page', () => {
	it('shows the first step with its section and ingredients, and moves between steps with the buttons', async () => {
		const user = userEvent.setup();
		show();
		expect(screen.getByRole('heading', { level: 1, name: 'Pasta Bake' })).toBeTruthy();
		expect(stepLabel()).toBe('Step 1 of 4');
		expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1');
		expect(stage().getByText('Sauce')).toBeTruthy();
		expect(stage().getByText(/Fry/v).closest('p')?.textContent).toContain('onion (1)');
		expect(currentIngredients()).toEqual(['onion', 'olive oil']);
		expect(screen.getByRole('button', { name: 'Previous' }).hasAttribute('disabled')).toBe(true);
		expect(screen.getByRole('link', { name: 'Exit cook mode' }).getAttribute('href')).toBe('/recipes/Mains/Pasta%20Bake');
		await user.click(screen.getByRole('button', { name: 'Next' }));
		expect(stepLabel()).toBe('Step 2 of 4');
		expect(currentIngredients()).toEqual(['tomatoes']);
		await user.click(screen.getByRole('button', { name: 'Next' }));
		await user.click(screen.getByRole('button', { name: 'Next' }));
		expect(stepLabel()).toBe('Step 4 of 4');
		expect(stage().getByText('Pasta')).toBeTruthy();
		expect(stage().getByText('Save some pasta water.')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled')).toBe(true);
		await user.click(screen.getByRole('button', { name: 'Previous' }));
		expect(stepLabel()).toBe('Step 3 of 4');
	});

	it('moves between steps with the arrow keys', async () => {
		show();
		await fireEvent.keyDown(document, { key: 'ArrowRight' });
		expect(stepLabel()).toBe('Step 2 of 4');
		await fireEvent.keyDown(document, { key: 'ArrowRight' });
		await fireEvent.keyDown(document, { key: 'ArrowRight' });
		await fireEvent.keyDown(document, { key: 'ArrowRight' });
		expect(stepLabel()).toBe('Step 4 of 4');
		await fireEvent.keyDown(document, { key: 'ArrowLeft' });
		expect(stepLabel()).toBe('Step 3 of 4');
		await fireEvent.keyDown(document, { key: 'ArrowLeft', ctrlKey: true });
		await fireEvent.keyDown(document, { key: 'Enter' });
		expect(stepLabel()).toBe('Step 3 of 4');
		await fireEvent.keyDown(document, { key: 'ArrowLeft' });
		await fireEvent.keyDown(document, { key: 'ArrowLeft' });
		await fireEvent.keyDown(document, { key: 'ArrowLeft' });
		expect(stepLabel()).toBe('Step 1 of 4');
	});

	it('goes back to the top of the step when a long step left the page scrolled down', async () => {
		show();
		const region = screen.getByRole('region', { name: 'Current step' });
		const scroll = vi.spyOn(region, 'scrollIntoView');
		const top = vi.spyOn(region, 'getBoundingClientRect');
		top.mockReturnValue(new DOMRect(0, 90, 358, 400));
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		expect(scroll).not.toHaveBeenCalled();
		top.mockReturnValue(new DOMRect(0, -400, 358, 900));
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		expect(scroll).toHaveBeenCalledTimes(1);
	});

	it('does not scroll when an arrow key on the last step leaves the step the same', async () => {
		show();
		for (let press = 0; press < 3; press++) await fireEvent.keyDown(document, { key: 'ArrowRight' });
		expect(stepLabel()).toBe('Step 4 of 4');
		const region = screen.getByRole('region', { name: 'Current step' });
		const scroll = vi.spyOn(region, 'scrollIntoView');
		vi.spyOn(region, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -400, 358, 900));
		await fireEvent.keyDown(document, { key: 'ArrowRight' });
		expect(stepLabel()).toBe('Step 4 of 4');
		expect(scroll).not.toHaveBeenCalled();
	});

	it('jumps to a step from the overview', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('button', { name: 'All steps' }));
		const dialog = await screen.findByRole('dialog', { name: 'All steps' });
		expect(within(dialog).getByRole('heading', { name: 'Pasta' })).toBeTruthy();
		expect(
			within(dialog)
				.getByRole('button', { name: /^Step 1 Fry onion/v })
				.getAttribute('aria-current')
		).toBe('step');
		await user.click(within(dialog).getByRole('button', { name: /^Step 3 Boil pasta/v }));
		expect(stepLabel()).toBe('Step 3 of 4');
	});

	it('scales the amounts to the servings in the link', () => {
		show(pageData(text, 4));
		expect(stage().getByText(/Fry/v).closest('p')?.textContent).toContain('onion (2)');
		expect(screen.getByRole('checkbox', { name: /4 tbsp olive oil/v })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Exit cook mode' }).getAttribute('href')).toBe('/recipes/Mains/Pasta%20Bake?servings=4');
	});

	it('keeps the screen on and starts timers that keep running across steps and ring when done', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const { unmount } = show();
		await vi.waitFor(() => {
			expect(browser.wake.request).toHaveBeenCalledWith('screen');
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		const start = screen.getByRole('button', { name: 'Start 10 min' });
		expect(screen.queryByRole('button', { name: /Start a little/v })).toBeNull();
		await fireEvent.click(start);
		expect(browser.requestPermission).toHaveBeenCalledTimes(1);
		expect(screen.getByRole('region', { name: 'Timers' })).toBeTruthy();
		expect(screen.getByText('sauce (step 2)')).toBeTruthy();

		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Start 8 min' }));
		expect(browser.requestPermission).toHaveBeenCalledTimes(1);
		expect(screen.getByText('8 min (step 3)')).toBeTruthy();

		vi.advanceTimersByTime(8 * 60_000);
		flushSync();
		expect(await screen.findByText('8 min (step 3) is done')).toBeTruthy();
		expect(screen.getAllByText('Done')).toHaveLength(1);
		expect(browser.didVibrate).toHaveBeenCalledTimes(1);
		expect(browser.beep).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(2 * 60_000);
		flushSync();
		expect(screen.getAllByText('Done')).toHaveLength(2);
		expect(browser.didVibrate).toHaveBeenCalledTimes(2);

		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss sauce (step 2)' }));
		expect(screen.getAllByText('Done')).toHaveLength(1);
		unmount();
		expect(browser.wake.sentinel.release).toHaveBeenCalled();
	});

	it('shows optional ingredients and notes without servings, or says that a step has no ingredients', async () => {
		const view = show(pageData('Season with @salt{}(to taste) and @?chili flakes{1%pinch}.'));
		expect(screen.getByRole('checkbox', { name: 'salt to taste' })).toBeTruthy();
		expect(screen.getByRole('checkbox', { name: '1 pinch chili flakes optional' })).toBeTruthy();
		await view.rerender({ data: pageData('Rest the dough.') });
		expect(screen.getByText('No ingredients listed.')).toBeTruthy();
	});

	it('says so when the recipe has no steps, and ignores the arrow keys', async () => {
		show(pageData('---\ntitle: Empty\n---\n'));
		await fireEvent.keyDown(document, { key: 'ArrowRight' });
		expect(screen.getByRole('heading', { name: 'This recipe has no steps yet' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'All steps' })).toBeNull();
		expect(screen.getByRole('link', { name: 'Exit cook mode' })).toBeTruthy();
	});
});
