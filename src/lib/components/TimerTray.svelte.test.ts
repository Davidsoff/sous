import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COOK_TIMERS, CookTimers } from '../ui/cook-timers.svelte';
import TimerTray from './TimerTray.svelte';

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

describe('TimerTray', () => {
	it('shows nothing without timers', () => {
		show();
		expect(screen.queryByRole('region', { name: 'Timers' })).toBeNull();
	});

	it('shows each timer with its time left and progress', async () => {
		show();
		timers.start('Pasta (step 2)', 600);
		timers.start('Sauce (step 3)', 65);
		flushSync();
		expect(screen.getByRole('region', { name: 'Timers' })).toBeTruthy();
		expect(screen.getByText('Pasta (step 2)')).toBeTruthy();
		expect(screen.getByText('10:00')).toBeTruthy();
		expect(screen.getByText('1:05')).toBeTruthy();
		expect(screen.getByRole('progressbar', { name: 'Pasta (step 2) progress' })).toBeTruthy();
		expect(document.querySelectorAll('.timer-tray [data-icon="timer"]')).toHaveLength(2);

		vi.advanceTimersByTime(60_000);
		flushSync();
		expect(screen.getByText('9:00')).toBeTruthy();
		expect(screen.getByText('0:05')).toBeTruthy();
	});

	it('pauses, resumes, adds a minute and dismisses', async () => {
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		show();
		timers.start('Rice', 120);
		flushSync();

		await user.click(screen.getByRole('button', { name: 'Pause Rice' }));
		expect(timers.timers.at(0)?.running).toBe(false);
		await user.click(screen.getByRole('button', { name: 'Resume Rice' }));
		expect(timers.timers.at(0)?.running).toBe(true);
		await user.click(screen.getByRole('button', { name: 'Add 1 minute to Rice' }));
		expect(timers.timers.at(0)?.total).toBe(180);
		await user.click(screen.getByRole('button', { name: 'Dismiss Rice' }));
		expect(timers.timers).toEqual([]);
		expect(screen.queryByText('Rice')).toBeNull();
	});

	it('shows a finished timer as done until dismissed', async () => {
		show();
		timers.start('Eggs', 5);
		flushSync();
		vi.advanceTimersByTime(6000);
		flushSync();
		expect(screen.getByText('Done')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Pause Eggs' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Resume Eggs' })).toBeNull();
		expect(screen.getByRole('button', { name: 'Dismiss Eggs' }).closest('[data-done]')).toBeTruthy();
	});

	it('needs the timers from its page', () => {
		expect(() => render(TimerTray)).toThrow('getCookTimers needs setCookTimers');
	});
});
