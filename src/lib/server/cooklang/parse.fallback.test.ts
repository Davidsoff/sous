import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecipe } from './parse';

let failWhen: (text: string) => Error | null = () => null;

vi.mock('./wasm', async (importOriginal) => {
	const original = await importOriginal<typeof import('./wasm')>();
	return {
		...original,
		parseRaw: (text: string) => {
			const error = failWhen(text);
			if (error) throw error;
			return original.parseRaw(text);
		}
	};
});

afterEach(() => {
	failWhen = () => null;
});

describe('parser fallbacks', () => {
	it('shows every timer as text when the parser still fails on one', () => {
		failWhen = (text) => (text.includes('~') ? new WebAssembly.RuntimeError('unreachable') : null);
		const parsed = parseRecipe('Bake ~{5%min}, then ~rest{}.');
		expect(parsed.warnings).toEqual(['The recipe parser failed on a timer, so all timers are shown as text.']);
		expect(parsed.timers).toEqual([]);
		expect(parsed.sections[0].content[0]).toMatchObject({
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

	it('passes on other errors', () => {
		failWhen = () => new TypeError('broken');
		expect(() => parseRecipe('x')).toThrow('broken');
	});
});
