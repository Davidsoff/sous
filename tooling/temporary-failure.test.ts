import { expect, test } from 'vitest';

test('temporary: a test that fails makes the test job fail', () => {
	expect('this test').toBe('a failure on purpose');
});
