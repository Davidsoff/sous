import { describe, expect, it } from 'vitest';
import { parseHouseholdSettings, serializeHouseholdSettings } from './household';

describe('household settings file', () => {
	it('gives show when the file is missing or empty', () => {
		expect(parseHouseholdSettings('')).toEqual({ pantrySubtraction: 'show' });
		expect(parseHouseholdSettings('\n# no settings yet\n')).toEqual({ pantrySubtraction: 'show' });
	});

	it('gives show when the key is missing', () => {
		expect(parseHouseholdSettings('theme = "dark"\n')).toEqual({ pantrySubtraction: 'show' });
	});

	it('reads both modes', () => {
		expect(parseHouseholdSettings('pantry_subtraction = "subtract"\n')).toEqual({ pantrySubtraction: 'subtract' });
		expect(parseHouseholdSettings('pantry_subtraction = "show"\n')).toEqual({ pantrySubtraction: 'show' });
	});

	it('refuses an unknown value', () => {
		expect(() => parseHouseholdSettings('pantry_subtraction = "hide"\n')).toThrow(
			'pantry_subtraction is "hide", but it must be "show" or "subtract"'
		);
		expect(() => parseHouseholdSettings('pantry_subtraction = true\n')).toThrow(
			'pantry_subtraction is true, but it must be "show" or "subtract"'
		);
	});

	it('refuses text that is not TOML', () => {
		expect(() => parseHouseholdSettings('pantry_subtraction = \n')).toThrow();
	});

	it('writes the mode so that it reads back the same', () => {
		expect(serializeHouseholdSettings({ pantrySubtraction: 'subtract' })).toBe('pantry_subtraction = "subtract"\n');
		for (const pantrySubtraction of ['show', 'subtract'] as const) {
			expect(parseHouseholdSettings(serializeHouseholdSettings({ pantrySubtraction }))).toEqual({ pantrySubtraction });
		}
	});

	it('keeps the other settings in the file and replaces a bad mode', () => {
		const current = 'theme = "dark"\npantry_subtraction = "hide"\n';
		expect(serializeHouseholdSettings({ pantrySubtraction: 'show' }, current)).toBe('theme = "dark"\npantry_subtraction = "show"\n');
		expect(() => serializeHouseholdSettings({ pantrySubtraction: 'show' }, 'theme = ')).toThrow();
	});
});
