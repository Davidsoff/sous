import { describe, expect, it } from 'vitest';
import { parseHouseholdSettings, serializeHouseholdSettings } from './household';

describe('household settings file', () => {
	it('reads the mode, gives show when the file or the key is missing, and refuses an unknown value or text that is not TOML', () => {
		expect(() => parseHouseholdSettings('pantry_subtraction = "hide"\n')).toThrow(
			'pantry_subtraction is "hide", but it must be "show" or "subtract"'
		);
		expect(() => parseHouseholdSettings('pantry_subtraction = true\n')).toThrow(
			'pantry_subtraction is true, but it must be "show" or "subtract"'
		);
		expect(() => parseHouseholdSettings('pantry_subtraction = \n')).toThrow();
		for (const [text, pantrySubtraction] of [
			['', 'show'],
			['\n# no settings yet\n', 'show'],
			['theme = "dark"\n', 'show'],
			['pantry_subtraction = "subtract"\n', 'subtract'],
			['pantry_subtraction = "show"\n', 'show']
		] as const) {
			expect(parseHouseholdSettings(text), text).toEqual({ pantrySubtraction });
		}
	});

	it('writes the mode so that it reads back the same, and keeps the other settings in the file', () => {
		expect(serializeHouseholdSettings({ pantrySubtraction: 'subtract' })).toBe('pantry_subtraction = "subtract"\n');
		for (const pantrySubtraction of ['show', 'subtract'] as const) {
			expect(parseHouseholdSettings(serializeHouseholdSettings({ pantrySubtraction }))).toEqual({ pantrySubtraction });
		}
		const current = 'theme = "dark"\npantry_subtraction = "hide"\n';
		expect(serializeHouseholdSettings({ pantrySubtraction: 'show' }, current)).toBe('theme = "dark"\npantry_subtraction = "show"\n');
		expect(() => serializeHouseholdSettings({ pantrySubtraction: 'show' }, 'theme = ')).toThrow();
	});
});
