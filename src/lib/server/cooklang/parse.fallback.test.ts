import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecipe } from './parse';
import type { RawParseResult } from './wasm';

let failWhen = (_text: string): Error | null => null;
let change = (raw: RawParseResult): RawParseResult => raw;

vi.mock('./wasm', async (importOriginal) => {
	const original = await importOriginal<typeof import('./wasm')>();
	return {
		...original,
		parseRaw: (text: string) => {
			const error = failWhen(text);
			if (error) throw error;
			return change(original.parseRaw(text));
		}
	};
});

afterEach(() => {
	failWhen = () => null;
	change = (raw) => raw;
});

describe('parser fallbacks', () => {
	it('shows every timer as text when the parser still fails on one', () => {
		failWhen = (text) => (text.includes('~') ? new WebAssembly.RuntimeError('unreachable') : null);
		const parsed = parseRecipe('Bake ~{5%min}, then ~rest{}.');
		expect(parsed.warnings).toEqual(['The recipe parser failed on a timer, so all timers are shown as text.']);
		expect(parsed.timers).toEqual([]);
		expect(parsed.sections.at(0)?.content.at(0)).toMatchObject({
			type: 'step',
			step: { items: [{ type: 'text', value: 'Bake ≈{5%min}, then ≈rest{}.' }] }
		});
	});

	it('shows an empty recipe when the parser fails on the whole file', () => {
		failWhen = (text) => (text ? new WebAssembly.RuntimeError('unreachable') : null);
		const parsed = parseRecipe('Anything');
		expect(parsed.warnings).toEqual(['The recipe parser failed on this file. Check its syntax in the editor.']);
		expect(parsed.sections).toEqual([]);
	});

	it('fails when the parser gives a step an inline quantity that it does not list', () => {
		change = (raw) => ({ ...raw, recipe: { ...raw.recipe, inline_quantities: [] } });
		expect(() => parseRecipe('Heat to 220 °C.')).toThrow('The recipe parser gave no inline quantity number 0.');
	});

	it('passes on other errors', () => {
		failWhen = () => new TypeError('broken');
		expect(() => parseRecipe('x')).toThrow('broken');
	});
});
