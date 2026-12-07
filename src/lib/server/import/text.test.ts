import { describe, expect, it } from 'vitest';
import { escapeRegex } from './text';

describe('escapeRegex', () => {
	it('escapes every regex special character', () => {
		const special = '.*+?^${}()|[]\\';
		expect(escapeRegex(special)).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');
		const exact = new RegExp(`^${escapeRegex(special)}$`, 'v');
		expect(exact.test(special)).toBe(true);
		expect(escapeRegex('a-b c')).toBe('a-b c');
	});
});
