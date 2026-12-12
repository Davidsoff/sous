import { stringify } from 'yaml';
import { ingredientToken, parseIngredientLine, type IngredientLine } from '../../cooklang/ingredient-line';
import type { ImportedRecipe } from './jsonld';
import { escapeRegex } from './text';

export function escapeStep(text: string): string {
	return text
		.replaceAll('@', ' at ')
		.replaceAll(/#(?=\S)/gv, 'no. ')
		.replaceAll('~', '≈')
		.replaceAll('{', '(')
		.replaceAll('}', ')')
		.replaceAll(/-{2,}/gv, '–')
		.replaceAll('[-', '[ -')
		.replace(/^[\s=>]+/v, '')
		.replaceAll(/\s+/gv, ' ')
		.trim();
}

const NUMBER = String.raw`\d+(?:[,.]\d+)?`;
const TIME_UNIT = 'hours?|hrs?|mins?|minutes?|minuten|minuut|secs?|seconds?|seconden|uur';
const TIMER_RE = new RegExp(String.raw`\b(?<start>${NUMBER})(?:\s*(?:-|–|to)\s*(?<end>${NUMBER}))?\s*(?<unit>${TIME_UNIT})\b`, 'giv');

export function markTimers(step: string): string {
	return step.replaceAll(TIMER_RE, (_, start: string, end: string | undefined, unit: string) => {
		const amount = end ? `${start.replace(',', '.')}-${end.replace(',', '.')}` : start.replace(',', '.');
		return `~{${amount}%${unit.toLowerCase()}}`;
	});
}

function singular(word: string): string {
	if (word.length <= 3) return word;
	if (/ies$/iv.test(word)) return word.slice(0, -3) + 'y';
	if (/oes$/iv.test(word) || /ches$|shes$|sses$/iv.test(word)) return word.slice(0, -2);
	if (/s$/iv.test(word) && !/ss$/iv.test(word)) return word.slice(0, -1);
	return word;
}

// `large red onions` → `large red onions`, `onions`, `onion`.
export function nameVariants(name: string): string[] {
	const words = name.toLowerCase().match(/\S+/gv) ?? [];
	const last = words.at(-1) ?? '';
	const variants = [words.join(' '), words.map((word) => singular(word)).join(' '), words.slice(-2).join(' '), last, singular(last)];
	return [...new Set(variants)].filter((v) => v.length >= 3);
}

interface Found {
	start: number;
	end: number;
	ingredient: IngredientLine;
}

function variantPattern(variant: string): RegExp {
	const words = escapeRegex(variant).replaceAll(' ', String.raw`\s+`);
	return new RegExp(String.raw`(?<![\p{L}\p{N}])${words}(?![\p{L}\p{N}])`, 'giu');
}

// The first mention of the ingredient that does not overlap a span that is already taken.
function freeMention(step: string, patterns: RegExp[], taken: [number, number][]): [number, number] | null {
	for (const pattern of patterns) {
		const spans = step.matchAll(pattern).map((match): [number, number] => [match.index, match.index + match[0].length]);
		const free = spans.find(([start, end]) => taken.every(([s, e]) => !(start < e && end > s)));
		if (free) return free;
	}
	return null;
}

// Each ingredient goes into the first step that mentions it; `unused` lists the ones no step mentions.
export function annotateSteps(steps: string[], ingredients: IngredientLine[]): { steps: string[]; unused: number[] } {
	const used = new Set<number>();
	const candidates = ingredients
		.map((ingredient, index) => ({ ingredient, index, patterns: nameVariants(ingredient.name).map((variant) => variantPattern(variant)) }))
		.toSorted((a, b) => b.ingredient.name.length - a.ingredient.name.length);
	const result = steps.map((step) => {
		const timers = step.matchAll(/~\{[^\}]*\}/gv);
		const taken = timers.map((m): [number, number] => [m.index, m.index + m[0].length]).toArray();
		const found: Found[] = [];
		for (const { ingredient, index, patterns } of candidates) {
			if (used.has(index)) continue;
			const free = freeMention(step, patterns, taken);
			if (!free) continue;
			const [start, end] = free;
			taken.push(free);
			found.push({ start, end, ingredient });
			used.add(index);
		}
		let annotated = step;
		const lastFirst = found.toSorted((a, b) => b.start - a.start);
		for (const { start, end, ingredient } of lastFirst) {
			annotated = annotated.slice(0, start) + ingredientToken(ingredient) + annotated.slice(end);
		}
		return annotated;
	});
	return { steps: result, unused: ingredients.map((_, index) => index).filter((index) => !used.has(index)) };
}

function minutes(value: number | null): string | null {
	return value === null ? null : `${String(value)} minutes`;
}

function isHeading(line: string): boolean {
	return /:\s*$/v.test(line) && !/\d/v.test(line) && line.split(/\s+/v).length <= 6;
}

export function frontMatter(recipe: ImportedRecipe): string {
	const meta: Record<string, unknown> = {};
	const put = (key: string, value: unknown) => {
		if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) return;
		meta[key] = value;
	};
	put('title', recipe.title);
	put('description', recipe.description);
	put('author', recipe.author);
	if (recipe.sourceUrl) put('source', recipe.sourceName ? { name: recipe.sourceName, url: recipe.sourceUrl } : recipe.sourceUrl);
	const servings = recipe.servings && /^\d+$/v.test(recipe.servings.trim()) ? Number(recipe.servings) : recipe.servings;
	put('servings', servings);
	put('prep time', minutes(recipe.prepMinutes));
	put('cook time', minutes(recipe.cookMinutes));
	if (recipe.prepMinutes === null && recipe.cookMinutes === null) put('time', minutes(recipe.totalMinutes));
	put('course', recipe.course);
	put('cuisine', recipe.cuisine);
	put('tags', recipe.tags);
	return Object.keys(meta).length > 0 ? `---\n${stringify(meta, { lineWidth: 0 })}---\n\n` : '';
}

export function toCooklang(recipe: ImportedRecipe): string {
	const ingredients = recipe.ingredients.filter((line) => !isHeading(line)).map((line) => parseIngredientLine(line));
	const sections = recipe.sections.map((section) => {
		return {
			name: section.name,
			steps: section.steps.map((s) => markTimers(escapeStep(s))).filter(Boolean)
		};
	});
	const flat = sections.flatMap((s) => s.steps);
	const { steps, unused } = annotateSteps(flat, ingredients);
	const blocks: string[] = [];
	if (unused.length > 0) {
		const tokens = ingredients.filter((_, index) => unused.includes(index)).map((ingredient) => ingredientToken(ingredient));
		blocks.push(`Get ready: ${tokens.join(', ')}.`);
	}
	let next = 0;
	for (const section of sections) {
		if (section.name) blocks.push(`== ${escapeStep(section.name.replaceAll('=', ' '))} ==`);
		blocks.push(...steps.slice(next, next + section.steps.length));
		next += section.steps.length;
	}
	return `${frontMatter(recipe)}${blocks.join('\n\n')}\n`;
}
