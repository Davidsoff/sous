import { describe, expect, it } from 'vitest';
import { escapeRegex } from './text';

describe('escapeRegex', () => {
	it('escapes every regex special character', () => {
		const special = '.*+?^${}()|[]\\';
		expect(escapeRegex(special)).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');
		expect(new RegExp(`^${escapeRegex(special)}$`).test(special)).toBe(true);
		expect(escapeRegex('a-b c')).toBe('a-b c');
	});
});
