import { expect, it } from 'vitest';
import { ImportError } from './errors';

it('reads as an import error with a 422 status by default', () => {
	const error = new ImportError('No recipe found on that page');
	expect(String(error)).toBe('ImportError: No recipe found on that page');
	expect(error.status).toBe(422);
	expect(new ImportError('Too large', 413).status).toBe(413);
});
