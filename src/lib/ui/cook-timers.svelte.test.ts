import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CookTimers } from './cook-timers.svelte';

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-05T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('CookTimers', () => {
	it('adds a minute, also to a paused or finished timer', () => {
		const onFinish = vi.fn();
		const timers = new CookTimers({ onFinish });
		const id = timers.start('Eggs', 30);
		timers.addMinute(id);
		expect(timers.timers.at(0)).toMatchObject({ remaining: 90, total: 90 });

		timers.pause(id);
		timers.addMinute(id);
		expect(timers.timers.at(0)).toMatchObject({ remaining: 150, running: false });
		timers.resume(id);

		vi.advanceTimersByTime(150_000);
		expect(onFinish).toHaveBeenCalledTimes(1);
		expect(timers.timers.at(0)?.done).toBe(true);
		timers.addMinute(id);
		expect(timers.timers.at(0)).toMatchObject({ done: false, running: true, remaining: 60 });
		vi.advanceTimersByTime(60_000);
		expect(onFinish).toHaveBeenCalledTimes(2);
		timers.destroy();
	});

	it('runs several timers at once, rings once for each finished timer and stops ticking when none are left', () => {
		const onFinish = vi.fn();
		const timers = new CookTimers({ onFinish, tickMs: 1000 });
		const toast = timers.start('Toast', 5);
		const stew = timers.start('Stew', 600);
		expect([toast, stew]).toEqual([1, 2]);
		expect(timers.timers).toMatchObject([
			{ id: 1, label: 'Toast', total: 5, running: true, done: false, remaining: 5, progress: 0 },
			{ id: 2, label: 'Stew', total: 600, running: true, done: false, remaining: 600, progress: 0 }
		]);
		vi.advanceTimersByTime(4000);
		expect(onFinish).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1000);
		expect(onFinish).toHaveBeenCalledTimes(1);
		expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({ id: toast, label: 'Toast' }));
		vi.advanceTimersByTime(55_000);
		expect(onFinish).toHaveBeenCalledTimes(1);
		expect(timers.timers).toMatchObject([
			{ label: 'Toast', done: true, running: false },
			{ label: 'Stew', done: false, running: true, remaining: 540, progress: 10 }
		]);

		timers.dismiss(toast);
		expect(timers.timers.map((t) => t.label)).toEqual(['Stew']);
		expect(vi.getTimerCount()).toBe(1);
		timers.dismiss(stew);
		expect(vi.getTimerCount()).toBe(0);
		vi.advanceTimersByTime(600_000);
		expect(onFinish).toHaveBeenCalledTimes(1);
	});

	it('pauses and resumes one timer, leaves the other timers alone and stops on destroy', () => {
		const timers = new CookTimers({ now: () => Date.now() });
		const rice = timers.start('Rice', 120);
		timers.start('Eggs', 600);
		vi.advanceTimersByTime(30_000);
		timers.pause(rice);
		expect(timers.timers).toMatchObject([
			{ running: false, done: false, remaining: 90 },
			{ running: true, remaining: 570 }
		]);
		expect(vi.getTimerCount()).toBe(1);
		vi.advanceTimersByTime(60_000);
		expect(timers.timers.map((t) => t.remaining)).toEqual([90, 510]);
		timers.resume(rice);
		vi.advanceTimersByTime(10_000);
		expect(timers.timers.at(0)).toMatchObject({ running: true, remaining: 80 });
		timers.destroy();
		expect(vi.getTimerCount()).toBe(0);
		timers.destroy();
	});
});
