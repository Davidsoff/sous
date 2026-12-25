import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync(new URL('app.css', import.meta.url), 'utf8');
type Tokens = ReadonlyMap<string, string>;

// The custom properties of the first :root rule after the marker.
function tokensAfter(marker: string): Tokens {
	const start = css.indexOf(':root {', css.indexOf(marker));
	const lines = css.slice(start, css.indexOf('}', start)).split('\n');
	const declarations = lines.map((line) => line.trim()).filter((line) => line.startsWith('--'));
	return new Map(declarations.map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1, -1).trim()]));
}

const light = tokensAfter('@import');
const dark = new Map([...light, ...tokensAfter('(prefers-color-scheme: dark)')]);
const print = tokensAfter('@media print');

function color(tokens: Tokens, name: string): string {
	const value = tokens.get(name);
	if (value === undefined) throw new Error(`src/app.css has no ${name}`);
	return value.startsWith('var(') ? color(tokens, value.slice(4, -1)) : value;
}

// WCAG 2 relative luminance of #rgb or #rrggbb.
function luminance(hex: string): number {
	const digits = hex.length === 4 ? hex.replaceAll(/[0-9a-f]/gv, '$&$&') : hex;
	const [r = NaN, g = NaN, b = NaN] = [1, 3, 5].map((at) => {
		const channel = Number.parseInt(digits.slice(at, at + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(tokens: Tokens, front: string, back: string): number {
	const [low = 0, high = 0] = [luminance(color(tokens, front)), luminance(color(tokens, back))].toSorted((a, b) => a - b);
	return (high + 0.05) / (low + 0.05);
}

const SURFACES = ['--ui-background', '--sous-surface', '--ui-muted', '--sous-accent-soft'];
const TEXT = ['--ui-foreground', '--ui-muted-foreground', '--ui-destructive', '--sous-success', '--sous-warning'];
const EDGES = ['--ui-input', '--ui-ring', '--ui-ring-border'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const themes: [string, Tokens][] = [
	['light', light],
	['dark', dark],
	['light print', new Map([...light, ...print])],
	['dark print', new Map([...dark, ...print])]
];

test.each(themes)('each text pair has a contrast of 4.5:1 and each control edge and focus ring 3:1 in the %s theme', (_name, tokens) => {
	const pairs = [
		...SURFACES.flatMap((back) => TEXT.map((front) => ({ front, back, need: 4.5 }))),
		...SURFACES.flatMap((back) => EDGES.map((front) => ({ front, back, need: 3 }))),
		{ front: '--ui-primary-foreground', back: '--ui-primary', need: 4.5 },
		{ front: '--sous-label-text', back: '--sous-label', need: 4.5 },
		{ front: '--sous-label-muted', back: '--sous-label', need: 4.5 },
		...DAYS.map((day) => ({ front: `--sous-day-${day}-text`, back: `--sous-day-${day}`, need: 4.5 }))
	];
	const measured = pairs.map((pair) => ({ ...pair, ratio: contrast(tokens, pair.front, pair.back) }));
	expect(measured.filter(({ ratio, need }) => ratio < need || Number.isNaN(ratio))).toEqual([]);
});

test('data-day gives an element the color of its day', () => {
	const pairs = DAYS.map((day) => {
		const start = css.indexOf(`[data-day='${day.charAt(0).toUpperCase()}${day.slice(1)}']`);
		return css.slice(start, css.indexOf('}', start)).match(/--[\-a-z]+/gv);
	});
	expect(pairs).toEqual(DAYS.map((day) => ['--sous-day', `--sous-day-${day}`, '--sous-day-text', `--sous-day-${day}-text`]));
});

test('a printed page is black on white in both themes', () => {
	for (const [, tokens] of themes.slice(2)) {
		expect(SURFACES.map((name) => color(tokens, name))).toEqual(SURFACES.map(() => '#fff'));
		expect(['--ui-foreground', '--ui-primary', '--ui-destructive'].map((name) => color(tokens, name))).toEqual(['#000', '#000', '#000']);
	}
});
