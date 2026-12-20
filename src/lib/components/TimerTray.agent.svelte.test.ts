import { render, screen } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { COOK_TIMERS, CookTimers } from '../ui/cook-timers.svelte';
import TimerTray from './TimerTray.svelte';

const agent = createAgent();

let timers: CookTimers;
beforeEach(() => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	timers = new CookTimers();
});
afterEach(() => {
	timers.destroy();
	vi.useRealTimers();
});

function show() {
	return render(TimerTray, { context: new Map([[COOK_TIMERS, timers]]) });
}

const labels = () => {
	return agent
		.snapshot()
		.filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed')
		.map((entry) => entry.label);
};

test('an agent can pause, resume, lengthen and dismiss a timer', async () => {
	expect(() => render(TimerTray)).toThrow('getCookTimers needs setCookTimers');
	show();
	timers.start('Rice', 120);
	flushSync();

	const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more' && entry.component !== 'closed');
	for (const entry of entries) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
	expect(labels()).toEqual(['Rice progress', 'Pause Rice', 'Add 1 minute to Rice', 'Dismiss Rice']);

	const paused = await agent.act({ steps: [{ ref: 'Pause Rice', action: 'press' }] });
	expect(paused.ok, paused.error?.message).toBe(true);
	expect(timers.timers.at(0)?.running).toBe(false);
	expect(labels()).toContain('Resume Rice');

	const result = await agent.act({
		steps: [
			{ ref: 'Resume Rice', action: 'press' },
			{ ref: 'Add 1 minute to Rice', action: 'press' }
		]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(timers.timers.at(0)?.running).toBe(true);
	expect(timers.timers.at(0)?.total).toBe(180);

	const dismissed = await agent.act({ steps: [{ ref: 'Dismiss Rice', action: 'press' }] });
	expect(dismissed.ok, dismissed.error?.message).toBe(true);
	expect(timers.timers).toEqual([]);
	expect(screen.queryByText('Rice')).toBeNull();
	expect(labels()).toEqual([]);
});

test('an agent reads each timer with its time left and progress, and a finished timer as done', () => {
	show();
	expect(screen.queryByRole('region', { name: 'Timers' })).toBeNull();
	timers.start('Pasta (step 2)', 600);
	timers.start('Eggs', 5);
	flushSync();
	expect(screen.getByRole('region', { name: 'Timers' })).toBeTruthy();
	expect(screen.getByText('Pasta (step 2)')).toBeTruthy();
	expect(screen.getByText('10:00')).toBeTruthy();
	expect(screen.getByText('0:05')).toBeTruthy();
	expect(screen.getByRole('progressbar', { name: 'Pasta (step 2) progress' })).toBeTruthy();
	expect(document.querySelectorAll('.timer-tray [data-icon="timer"]')).toHaveLength(2);

	vi.advanceTimersByTime(60_000);
	flushSync();
	expect(screen.getByText('9:00')).toBeTruthy();
	expect(screen.getByText('Done')).toBeTruthy();
	expect(labels()).toEqual([
		'Pasta (step 2) progress',
		'Pause Pasta (step 2)',
		'Add 1 minute to Pasta (step 2)',
		'Dismiss Pasta (step 2)',
		'Eggs progress',
		'Add 1 minute to Eggs',
		'Dismiss Eggs'
	]);
	expect(screen.getByRole('button', { name: 'Dismiss Eggs' }).closest('[data-done]')).toBeTruthy();
});
