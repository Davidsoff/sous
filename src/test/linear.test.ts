import { expect, test } from 'vitest';
import { expectLinear } from './linear';

function linear(size: number): number {
	let sum = 0;
	for (let outer = 0; outer < size; outer++) sum += outer;
	return sum;
}

function quadratic(size: number): number {
	let sum = 0;
	for (let outer = 0; outer < size; outer++) {
		for (let inner = 0; inner < size; inner++) sum += outer ^ inner;
	}
	return sum;
}

test('expectLinear passes for a linear function', () => {
	expect(() => {
		expectLinear(linear, 30_000);
	}).not.toThrow();
});

test('expectLinear throws for a quadratic function', () => {
	expect(() => {
		expectLinear(quadratic, 30_000);
	}).toThrow();
}, 30_000);

test('expectLinear puts the label in the failure message', () => {
	expect(() => {
		expectLinear(quadratic, 30_000, 'slow-path-label');
	}).toThrow(/slow-path-label/v);
}, 30_000);
