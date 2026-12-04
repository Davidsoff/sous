import { describe, expect, it } from 'vitest';
import { errorCopy } from './error-page';

describe('errorCopy', () => {
	it('explains a missing page in plain words', () => {
		expect(errorCopy(404, 'Not Found')).toEqual({
			title: 'Page not found',
			text: 'The link may be out of date, or the recipe was renamed or deleted.'
		});
		expect(errorCopy(404, undefined).text).toBe('The link may be out of date, or the recipe was renamed or deleted.');
	});

	it("keeps the app's own message for a missing thing", () => {
		expect(errorCopy(404, 'Recipe not found: Pasta')).toEqual({ title: 'Page not found', text: 'Recipe not found: Pasta' });
	});

	it('replaces the generic server error', () => {
		expect(errorCopy(500, 'Internal Error')).toEqual({
			title: 'Something went wrong',
			text: 'Sous ran into a problem. Try again in a moment.'
		});
		expect(errorCopy(500, '').text).toBe('Sous ran into a problem. Try again in a moment.');
	});

	it('shows a specific message for other errors', () => {
		expect(errorCopy(409, 'Someone else changed this recipe')).toEqual({
			title: 'Something went wrong',
			text: 'Someone else changed this recipe'
		});
		expect(errorCopy(500, 'Not Found').text).toBe('Sous ran into a problem. Try again in a moment.');
	});
});
