import { expect } from 'vitest';

export const LONG = 50_000;

function elapsed(run: () => unknown): number {
	const start = performance.now();
	run();
	return performance.now() - start;
}

// A quadratic regex takes about 100 times longer on the long input than on the short one
// (10 times the size). The limit allows 30 times plus a floor for slow, instrumented or loaded runs.
export function expectLinear(run: (size: number) => unknown, size = LONG, label = ''): void {
	const short = size / 10;
	run(short);
	const base = Math.min(
		elapsed(() => run(short)),
		elapsed(() => run(short))
	);
	expect(
		elapsed(() => run(size)),
		label
	).toBeLessThan(base * 30 + 250);
}
