import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CookTimers } from './cook-timers.svelte';

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-05T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('CookTimers', () => {
	it('counts down a started timer', () => {
		const timers = new CookTimers();
		const id = timers.start('Pasta', 600);
		expect(id).toBe(1);
		expect(timers.timers).toMatchObject([{ id: 1, label: 'Pasta', total: 600, running: true, done: false, remaining: 600, progress: 0 }]);
		vi.advanceTimersByTime(60_000);
		expect(timers.timers.at(0)).toMatchObject({ remaining: 540, progress: 10 });
		timers.destroy();
	});

	it('pauses and resumes', () => {
		const timers = new CookTimers();
		const id = timers.start('Rice', 120);
		vi.advanceTimersByTime(30_000);
		timers.pause(id);
		expect(timers.timers.at(0)).toMatchObject({ running: false, done: false, remaining: 90 });
		vi.advanceTimersByTime(60_000);
		expect(timers.timers.at(0)?.remaining).toBe(90);
		timers.resume(id);
		vi.advanceTimersByTime(10_000);
		expect(timers.timers.at(0)).toMatchObject({ running: true, remaining: 80 });
		timers.destroy();
	});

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

	it('rings once when a timer finishes and stays done until dismissed', () => {
		const onFinish = vi.fn();
		const timers = new CookTimers({ onFinish, tickMs: 1000 });
		const short = timers.start('Toast', 5);
		timers.start('Stew', 600);
		vi.advanceTimersByTime(4000);
		expect(onFinish).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1000);
		expect(onFinish).toHaveBeenCalledTimes(1);
		expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({ id: short, label: 'Toast' }));
		vi.advanceTimersByTime(10_000);
		expect(onFinish).toHaveBeenCalledTimes(1);
		expect(timers.timers.map((t) => [t.label, t.done, t.running])).toEqual([
			['Toast', true, false],
			['Stew', false, true]
		]);

		timers.dismiss(short);
		expect(timers.timers.map((t) => t.label)).toEqual(['Stew']);
		timers.destroy();
	});

	it('runs several timers at once and stops ticking when none are left', () => {
		const onFinish = vi.fn();
		const timers = new CookTimers({ onFinish });
		const a = timers.start('A', 10);
		const b = timers.start('B', 20);
		expect(b).toBe(a + 1);
		timers.dismiss(a);
		timers.dismiss(b);
		expect(vi.getTimerCount()).toBe(0);
		vi.advanceTimersByTime(30_000);
		expect(onFinish).not.toHaveBeenCalled();
	});

	it('leaves other timers alone and stops on destroy', () => {
		const timers = new CookTimers({ now: () => Date.now() });
		const a = timers.start('A', 10);
		timers.start('B', 10);
		timers.pause(a);
		expect(timers.timers.map((t) => t.running)).toEqual([false, true]);
		expect(vi.getTimerCount()).toBe(1);
		timers.destroy();
		expect(vi.getTimerCount()).toBe(0);
		timers.destroy();
	});
});
