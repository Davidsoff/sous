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
const stepLabel = () => stage().getByText(/^Step \d+ of \d+$/).textContent;

function currentIngredients() {
	return [...document.querySelectorAll('[data-current]')].map((li) => li.querySelector('.name')?.textContent);
}

interface Wake {
	request: ReturnType<typeof vi.fn>;
	sentinel: { released: boolean; release: ReturnType<typeof vi.fn> };
}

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
	const vibrate = vi.fn(() => true);
	Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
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
		createOscillator = () => ({
			frequency: { value: 0 },
			connect: vi.fn(),
			start,
			stop: vi.fn(),
			onended: null,
			addEventListener: vi.fn()
		});
		createGain = () => ({ gain: { value: 0 }, connect: vi.fn() });
		close = vi.fn(async () => {});
	}
	vi.stubGlobal('AudioContext', Audio);
	return { shown, wake, vibrate, requestPermission, beep: start };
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
	it('shows the first step with its section, progress and ingredients', () => {
		show();
		expect(screen.getByRole('heading', { level: 1, name: 'Pasta Bake' })).toBeTruthy();
		expect(stepLabel()).toBe('Step 1 of 4');
		expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1');
		expect(stage().getByText('Sauce')).toBeTruthy();
		expect(stage().getByText(/Fry/).closest('p')?.textContent).toContain('onion (1)');
		expect(currentIngredients()).toEqual(['onion', 'olive oil']);
		expect(screen.getByRole('button', { name: 'Previous' }).hasAttribute('disabled')).toBe(true);
	});

	it('moves between steps with the buttons', async () => {
		const user = userEvent.setup();
		show();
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
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowRight' });
		expect(stepLabel()).toBe('Step 2 of 4');
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowRight' });
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowRight' });
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowRight' });
		expect(stepLabel()).toBe('Step 4 of 4');
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowLeft' });
		expect(stepLabel()).toBe('Step 3 of 4');
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowLeft', ctrlKey: true });
		await fireEvent.keyDown(globalThis.window, { key: 'Enter' });
		expect(stepLabel()).toBe('Step 3 of 4');
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowLeft' });
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowLeft' });
		await fireEvent.keyDown(globalThis.window, { key: 'ArrowLeft' });
		expect(stepLabel()).toBe('Step 1 of 4');
	});

	it('jumps to a step from the overview', async () => {
		const user = userEvent.setup();
		show();
		await user.click(screen.getByRole('button', { name: 'All steps' }));
		const dialog = await screen.findByRole('dialog', { name: 'All steps' });
		expect(within(dialog).getByRole('heading', { name: 'Pasta' })).toBeTruthy();
		expect(
			within(dialog)
				.getByRole('button', { name: /^Step 1 Fry onion/ })
				.getAttribute('aria-current')
		).toBe('step');
		await user.click(within(dialog).getByRole('button', { name: /^Step 3 Boil pasta/ }));
		expect(stepLabel()).toBe('Step 3 of 4');
	});

	it('scales the amounts to the servings in the link', () => {
		show(pageData(text, 4));
		expect(stage().getByText(/Fry/).closest('p')?.textContent).toContain('onion (2)');
		expect(screen.getByRole('checkbox', { name: /4 tbsp olive oil/ })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Exit cook mode' }).getAttribute('href')).toBe('/recipes/Mains/Pasta%20Bake?servings=4');
	});

	it('exits to the recipe page', () => {
		show();
		expect(screen.getByRole('link', { name: 'Exit cook mode' }).getAttribute('href')).toBe('/recipes/Mains/Pasta%20Bake');
	});

	it('ticks off ingredients for the mise en place', async () => {
		const user = userEvent.setup();
		show();
		const onion = screen.getByRole('checkbox', { name: /onion/ });
		await user.click(onion);
		expect(onion.getAttribute('aria-checked')).toBe('true');
		expect(onion.closest('li')?.hasAttribute('data-ready')).toBe(true);
		await user.click(onion);
		expect(onion.closest('li')?.hasAttribute('data-ready')).toBe(false);
	});

	it('keeps the screen on while cooking and lets go on leave', async () => {
		const { unmount } = show();
		await vi.waitFor(() => {
			expect(browser.wake.request).toHaveBeenCalledWith('screen');
		});
		unmount();
		expect(browser.wake.sentinel.release).toHaveBeenCalled();
	});

	it('starts timers that keep running across steps and ring when done', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		const start = screen.getByRole('button', { name: 'Start 10 min' });
		expect(screen.queryByRole('button', { name: /Start a little/ })).toBeNull();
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
		expect(browser.vibrate).toHaveBeenCalledTimes(1);
		expect(browser.beep).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(2 * 60_000);
		flushSync();
		expect(screen.getAllByText('Done')).toHaveLength(2);
		expect(browser.vibrate).toHaveBeenCalledTimes(2);

		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss sauce (step 2)' }));
		expect(screen.getAllByText('Done')).toHaveLength(1);
	});

	it('shows a notification when allowed', async () => {
		vi.unstubAllGlobals();
		browser = stubBrowser('granted');
		vi.useFakeTimers({ shouldAdvanceTime: true });
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Start 10 min' }));
		expect(browser.requestPermission).not.toHaveBeenCalled();
		vi.advanceTimersByTime(10 * 60_000);
		flushSync();
		expect(browser.shown).toEqual(['sauce (step 2) is done']);
	});

	it('still rings without notifications or a wake lock', async () => {
		vi.unstubAllGlobals();
		browser = stubBrowser(null);
		delete (navigator as { wakeLock?: unknown }).wakeLock;
		vi.useFakeTimers({ shouldAdvanceTime: true });
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Start 10 min' }));
		vi.advanceTimersByTime(10 * 60_000);
		flushSync();
		expect(await screen.findByText('sauce (step 2) is done')).toBeTruthy();
		expect(browser.beep).toHaveBeenCalled();
	});

	it('says so when the recipe has no steps', () => {
		show(pageData('---\ntitle: Empty\n---\n'));
		expect(screen.getByRole('heading', { name: 'This recipe has no steps yet' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'All steps' })).toBeNull();
		expect(screen.getByRole('link', { name: 'Exit cook mode' })).toBeTruthy();
	});
});
