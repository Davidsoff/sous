import { describe, expect, it } from 'vitest';
import { asObject, hasFlag, InputError, integer, oneOf, optionalText, quantity, readJson, text, textList } from './input';

describe('input', () => {
	it('reads JSON objects', async () => {
		expect(await readJson(new Request('https://x', { method: 'POST', body: '{"a":1}' }))).toEqual({ a: 1 });
		await expect(readJson(new Request('https://x', { method: 'POST', body: '{' }))).rejects.toThrow('The request body is not valid JSON');
		await expect(readJson(new Request('https://x', { method: 'POST', body: '[1]' }))).rejects.toThrow('The request must be a JSON object');
		expect(() => asObject(null, 'Each recipe')).toThrow('Each recipe must be a JSON object');
		expect(() => asObject('x')).toThrow(InputError);
		expect(new InputError('x')).toMatchObject({ name: 'InputError', status: 400 });
	});

	it('reads text', () => {
		expect(text({ a: ' x ' }, 'a')).toBe(' x ');
		expect(text({ a: ' ' }, 'a', { allowEmpty: true })).toBe(' ');
		expect(() => text({ a: ' ' }, 'a')).toThrow('"a" is empty');
		expect(() => text({ a: 1 }, 'a')).toThrow('"a" must be text');
		expect(() => text({}, 'a')).toThrow('"a" must be text');
		expect(text({ a: 'abc' }, 'a', { max: 3 })).toBe('abc');
		expect(() => text({ a: 'abcd' }, 'a', { max: 3 })).toThrow('"a" is longer than 3 characters');
		expect(() => text({ a: 'x'.repeat(1_000_001) }, 'a')).toThrow('longer than 1000000');
		expect(optionalText({}, 'a')).toBeNull();
		expect(optionalText({ a: null }, 'a')).toBeNull();
		expect(optionalText({ a: '' }, 'a')).toBeNull();
		expect(optionalText({ a: ' ' }, 'a')).toBe(' ');
		expect(() => optionalText({ a: 'abcd' }, 'a', { max: 3 })).toThrow('longer');
		expect(() => optionalText({ a: 2 }, 'a')).toThrow('must be text');
	});

	it('reads numbers, flags, lists and choices', () => {
		expect(integer({ a: 0 }, 'a')).toBe(0);
		expect(integer({ a: 3 }, 'a', 3)).toBe(3);
		expect(() => integer({ a: 2 }, 'a', 3)).toThrow('"a" must be a whole number of at least 3');
		expect(() => integer({ a: 1.5 }, 'a')).toThrow('whole number');
		expect(() => integer({ a: '1' }, 'a')).toThrow('whole number');
		expect(hasFlag({}, 'a')).toBe(false);
		expect(hasFlag({}, 'constructor')).toBe(false);
		expect(hasFlag({ a: true }, 'a')).toBe(true);
		expect(hasFlag({ a: false }, 'a')).toBe(false);
		expect(() => hasFlag({ a: 'yes' }, 'a')).toThrow('"a" must be true or false');
		expect(textList({ a: ['x', 'y'] }, 'a')).toEqual(['x', 'y']);
		expect(() => textList({ a: ['x', 1] }, 'a')).toThrow('"a" must be a list of text');
		expect(() => textList({ a: 'x' }, 'a')).toThrow('list of text');
		expect(textList({ a: ['x', 'y'] }, 'a', 2)).toHaveLength(2);
		expect(() => textList({ a: ['x', 'y', 'z'] }, 'a', 2)).toThrow('"a" has more than 2 items');
		expect(oneOf({ a: 'x' }, 'a', ['x', 'y'])).toBe('x');
		expect(() => oneOf({ a: 'z' }, 'a', ['x', 'y'])).toThrow('"a" must be one of: x, y');
		expect(() => oneOf({ a: 1 }, 'a', ['x'])).toThrow(InputError);
	});

	it('reads quantities', () => {
		expect(quantity({}, 'q')).toBeNull();
		expect(quantity({ q: null }, 'q')).toBeNull();
		expect(quantity({ q: '' }, 'q')).toBeNull();
		expect(quantity({ q: 2 }, 'q')).toEqual({ value: { kind: 'number', value: 2 }, unit: null, scalable: true });
		expect(quantity({ q: '2%kg' }, 'q')).toEqual({ value: { kind: 'number', value: 2 }, unit: 'kg', scalable: true });
		expect(quantity({ q: 'x'.repeat(100) }, 'q')).not.toBeNull();
		for (const bad of [0, -1, Infinity, '{', '}', 'a\nb', 'x'.repeat(101), true, {}, { length: 1 }, ['2']]) {
			expect(() => quantity({ q: bad }, 'q')).toThrow('"q" must be an amount like 2 or 2%kg');
		}
	});
});
