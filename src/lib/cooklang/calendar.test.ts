import { describe, expect, it } from 'vitest';
import {
	addDays,
	calendarDate,
	DAY_MS,
	isCalendarDate,
	isIsoWeek,
	isoWeek,
	isoWeekday,
	parseIsoDate,
	toIsoDate,
	weekDates,
	weekdayName,
	weekStart,
	weekTitle,
	WEEKDAYS
} from './calendar';

describe('calendarDate', () => {
	it('gives the date at midnight UTC', () => {
		expect(calendarDate(2028, 2, 29)?.toISOString()).toBe('2028-02-29T00:00:00.000Z');
		expect(calendarDate(2026, 12, 31)?.toISOString()).toBe('2026-12-31T00:00:00.000Z');
	});

	it('refuses values that roll into another date', () => {
		expect(calendarDate(2026, 2, 31)).toBeNull();
		expect(calendarDate(2027, 2, 29)).toBeNull();
		expect(calendarDate(2026, 0, 10)).toBeNull();
		expect(calendarDate(2026, 13, 1)).toBeNull();
		expect(calendarDate(2026, 4, 0)).toBeNull();
		expect(calendarDate(2026, 4, 31)).toBeNull();
		expect(calendarDate(50, 1, 1)).toBeNull();
	});
});

describe('isCalendarDate', () => {
	it('accepts real dates like 2026-12-04', () => {
		for (const date of ['2026-12-04', '2028-02-29', '2000-02-29', '2026-01-01']) expect(isCalendarDate(date), date).toBe(true);
	});

	it('refuses impossible dates and other shapes', () => {
		for (const date of [
			'2026-02-30',
			'2026-02-31',
			'2027-02-29',
			'1900-02-29',
			'2026-00-10',
			'2026-13-01',
			'2026-99-99',
			'2026-12-4',
			'2026-12-04x',
			'x2026-12-04',
			'04.12.2026',
			''
		]) {
			expect(isCalendarDate(date), date).toBe(false);
		}
	});
});

describe('isIsoWeek', () => {
	it('accepts weeks that exist', () => {
		for (const week of ['2026-W01', '2026-W49', '2026-W53', '2020-W53', '2025-W52']) expect(isIsoWeek(week), week).toBe(true);
	});

	it('refuses weeks that do not exist and other shapes', () => {
		for (const week of ['2026-W00', '2026-W54', '2026-W99', '2025-W53', '2027-W53', '2026-49', '2026-W5', '2026-W049', 'x2026-W49']) {
			expect(isIsoWeek(week), week).toBe(false);
		}
	});
});

describe('dates and weeks', () => {
	it('computes ISO weeks', () => {
		expect(isoWeek('2026-12-04')).toBe('2026-W49');
		expect(isoWeek('2021-01-03')).toBe('2020-W53');
		expect(isoWeek('2024-12-30')).toBe('2025-W01');
		expect(isoWeek('2026-01-01')).toBe('2026-W01');
	});
	it('finds week starts and dates', () => {
		expect(weekStart('2026-W49')).toBe('2026-11-30');
		expect(weekStart('2020-W53')).toBe('2020-12-28');
		expect(weekDates('2026-W49')).toEqual([
			'2026-11-30',
			'2026-12-01',
			'2026-12-02',
			'2026-12-03',
			'2026-12-04',
			'2026-12-05',
			'2026-12-06'
		]);
		expect(() => weekStart('2026-49')).toThrow('Invalid week');
		expect(() => weekStart('x2026-W49')).toThrow('Invalid week');
		expect(() => weekStart('2026-W490')).toThrow('Invalid week');
	});
	it('names weekdays and adds days', () => {
		expect(weekdayName('2026-11-30')).toBe('Monday');
		expect(weekdayName('2026-12-06')).toBe('Sunday');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
		expect(WEEKDAYS).toHaveLength(7);
	});
	it('counts weekdays from Monday', () => {
		expect(isoWeekday(parseIsoDate('2026-11-30'))).toBe(0);
		expect(isoWeekday(parseIsoDate('2026-12-05'))).toBe(5);
		expect(isoWeekday(parseIsoDate('2026-12-06'))).toBe(6);
	});
	it('reads and writes ISO dates in UTC', () => {
		expect(parseIsoDate('2026-02-03').toISOString()).toBe('2026-02-03T00:00:00.000Z');
		const lateEvening = new Date(Date.UTC(2026, 11, 31, 23, 59));
		expect(toIsoDate(lateEvening)).toBe('2026-12-31');
		expect(DAY_MS).toBe(24 * 60 * 60 * 1000);
	});
});

describe('weekTitle', () => {
	it('writes the week number without a leading zero', () => {
		expect(weekTitle('2026-W49')).toBe('Week 49, 2026');
		expect(weekTitle('2026-W10')).toBe('Week 10, 2026');
		expect(weekTitle('2026-W05')).toBe('Week 5, 2026');
		expect(weekTitle('2026-W01')).toBe('Week 1, 2026');
	});
});
