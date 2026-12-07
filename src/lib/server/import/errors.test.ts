import { expect, it } from 'vitest';
import { ImportError } from './errors';

it('reads as an import error with a 422 status by default', () => {
	const error = new ImportError('No recipe found on that page');
	expect(String(error)).toBe('ImportError: No recipe found on that page');
	expect(error.status).toBe(422);
	const tooLarge = new ImportError('Too large', 413);
	expect(tooLarge.status).toBe(413);
});

it('keeps the cause', () => {
	const cause = new Error('socket hang up');
	const error = new ImportError('Could not load example.com', 502, { cause });
	expect(error.cause).toBe(cause);
});
