import { describe, expect, it } from 'vitest';
import { addTime, isDone, pause, progress, remaining, resume, startTimer } from './timers';

describe('cook timers', () => {
	it('counts down and finishes', () => {
		const timer = startTimer(1, 'Simmer', 60, 1000);
		expect(timer).toEqual({ id: 1, label: 'Simmer', total: 60, endsAt: 61_000, left: 60 });
		expect(remaining(timer, 31_000)).toBe(30);
		expect(progress(timer, 31_000)).toBe(50);
		expect(isDone(timer, 60_999)).toBe(false);
		expect(isDone(timer, 61_000)).toBe(true);
		expect(remaining(timer, 99_000)).toBe(0);
		expect(progress(timer, 99_000)).toBe(100);
		expect(progress(timer, 0)).toBe(0);
	});

	it('pauses and resumes', () => {
		const timer = startTimer(1, 'Bake', 100, 0);
		const paused = pause(timer, 40_000);
		expect(paused).toMatchObject({ endsAt: null, left: 60 });
		expect(pause(paused, 90_000)).toBe(paused);
		expect(remaining(paused, 500_000)).toBe(60);
		const resumed = resume(paused, 200_000);
		expect(resumed.endsAt).toBe(260_000);
		expect(resume(resumed, 0)).toBe(resumed);
	});

	it('adds time', () => {
		const timer = startTimer(1, 'Rest', 60, 0);
		expect(addTime(timer, 60, 30_000)).toMatchObject({ endsAt: 120_000, total: 120 });
		expect(addTime(timer, 60, 90_000)).toMatchObject({ endsAt: 150_000, total: 120 });
		expect(addTime(pause(timer, 30_000), 60, 0)).toMatchObject({ endsAt: null, left: 90, total: 120 });
		expect(progress({ ...timer, total: 0 }, 0)).toBe(100);
	});
});
