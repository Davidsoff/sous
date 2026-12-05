import { describe, expect, it } from 'vitest';
import { calendarDate, isCalendarDate, isIsoWeek } from './calendar';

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
		for (const date of ['2026-02-30', '2026-02-31', '2027-02-29', '1900-02-29', '2026-00-10', '2026-13-01', '2026-99-99', '2026-12-4', '2026-12-04x', 'x2026-12-04', '04.12.2026', '']) {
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
