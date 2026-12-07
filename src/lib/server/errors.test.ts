import { describe, expect, it } from 'vitest';
import { messageFor, statusFor } from './errors';
import { GitError } from './git';
import { InputError } from './input';
import { PathError } from './paths';
import { StoreError } from './store';

describe('errors', () => {
	it('maps expected errors to statuses', () => {
		expect(statusFor(new PathError('x'))).toBe(400);
		expect(statusFor(new InputError('x'))).toBe(400);
		expect(statusFor(new StoreError('x', 409))).toBe(409);
		expect(statusFor(new StoreError('x', 599))).toBe(599);
		expect(statusFor(new GitError('x', [], ''))).toBe(502);
		expect(statusFor(new StoreError('x', 399))).toBeNull();
		expect(statusFor(new StoreError('x', 600))).toBeNull();
		const textStatus = Object.assign(new Error('x'), { status: '404' });
		expect(statusFor(textStatus)).toBeNull();
		expect(statusFor(new Error('x'))).toBeNull();
		expect(statusFor({ status: 404 })).toBeNull();
	});

	it('explains errors', () => {
		expect(messageFor(new GitError('git push failed', [], 'remote: hi\nfatal: denied\n'))).toBe('Git could not finish: fatal: denied');
		expect(messageFor(new GitError('git push failed', [], '  '))).toBe('Git could not finish: git push failed');
		expect(messageFor(new Error('boom'))).toBe('boom');
		expect(messageFor('plain')).toBe('plain');
	});
});
