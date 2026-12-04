import { stringify } from 'yaml';
import { ingredientToken, parseIngredientLine, type IngredientLine } from '../../cooklang/ingredient-line';
import type { ImportedRecipe } from './jsonld';

/** Makes plain text safe to use as a Cooklang step, so stray symbols aren't read as markup. */
export function escapeStep(text: string): string {
	return text
		.replace(/\s+/g, ' ')
		.replace(/@/g, ' at ')
		.replace(/#(?=\S)/g, 'no. ')
		.replace(/~/g, '≈')
		.replace(/\{/g, '(')
		.replace(/\}/g, ')')
		.replace(/--+/g, '–')
		.replace(/\[-/g, '[ -')
		.replace(/^[\s>=]+/, '')
		.replace(/\s+/g, ' ')
		.trim();
}

const TIMER_RE = /\b(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?))?\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?|minuten|minuut|uur|seconden)\b/gi;

/** Turns `bake for 20-25 minutes` into a Cooklang timer. */
export function markTimers(step: string): string {
	return step.replace(TIMER_RE, (_, start: string, end: string | undefined, unit: string) => {
		const amount = end ? `${start.replace(',', '.')}-${end.replace(',', '.')}` : start.replace(',', '.');
		return `~{${amount}%${unit.toLowerCase()}}`;
	});
}

function singular(word: string): string {
	if (word.length <= 3) return word;
	if (/ies$/i.test(word)) return word.slice(0, -3) + 'y';
	if (/oes$/i.test(word)) return word.slice(0, -2);
	if (/ches$|shes$|sses$/i.test(word)) return word.slice(0, -2);
	if (/s$/i.test(word) && !/ss$/i.test(word)) return word.slice(0, -1);
	return word;
}

/** Ways a step may mention an ingredient: `large red onions` → `large red onions`, `onions`, `onion`. */
export function nameVariants(name: string): string[] {
	const words = name.toLowerCase().split(/\s+/).filter(Boolean);
	const last = words[words.length - 1] ?? '';
	const variants = [words.join(' '), words.map(singular).join(' ')];
	if (words.length > 1) variants.push(words.slice(-2).join(' '), last, singular(last));
	return [...new Set(variants)].filter((v) => v.length >= 3);
}

interface Found {
	start: number;
	end: number;
	ingredient: number;
}

function escapeRegex(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Puts each ingredient into the first step that mentions it, with its amount.
 * Returns the steps and the ingredients no step mentions.
 */
export function annotateSteps(steps: string[], ingredients: IngredientLine[]): { steps: string[]; unused: number[] } {
	const used = new Set<number>();
	const patterns = ingredients.map((ingredient) =>
		nameVariants(ingredient.name).map((variant) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(variant).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu'))
	);
	const result = steps.map((step) => {
		const taken: Array<[number, number]> = [...step.matchAll(/~\{[^}]*\}/g)].map((m) => [m.index, m.index + m[0].length]);
		const found: Found[] = [];
		const order = ingredients.map((_, i) => i).sort((a, b) => ingredients[b].name.length - ingredients[a].name.length);
		for (const index of order) {
			if (used.has(index)) continue;
			for (const pattern of patterns[index]) {
				const match = pattern.exec(step);
				if (!match) continue;
				const start = match.index;
				const end = start + match[0].length;
				if (taken.some(([s, e]) => start < e && end > s)) continue;
				taken.push([start, end]);
				found.push({ start, end, ingredient: index });
				used.add(index);
				break;
			}
		}
		found.sort((a, b) => b.start - a.start);
		let annotated = step;
		for (const { start, end, ingredient } of found) {
			annotated = annotated.slice(0, start) + ingredientToken(ingredients[ingredient]) + annotated.slice(end);
		}
		return annotated;
	});
	return { steps: result, unused: ingredients.map((_, i) => i).filter((i) => !used.has(i)) };
}

function minutes(value: number | null): string | null {
	if (value === null) return null;
	return `${value} minutes`;
}

function isHeading(line: string): boolean {
	return /:\s*$/.test(line) && !/\d/.test(line) && line.split(/\s+/).length <= 6;
}

export function frontMatter(recipe: ImportedRecipe): string {
	const meta: Record<string, unknown> = {};
	const put = (key: string, value: unknown) => {
		if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return;
		meta[key] = value;
	};
	put('title', recipe.title);
	put('description', recipe.description);
	put('author', recipe.author);
	if (recipe.sourceUrl) put('source', recipe.sourceName ? { name: recipe.sourceName, url: recipe.sourceUrl } : recipe.sourceUrl);
	const servings = recipe.servings && /^\d+$/.test(recipe.servings.trim()) ? Number(recipe.servings.trim()) : recipe.servings;
	put('servings', servings);
	put('prep time', minutes(recipe.prepMinutes));
	put('cook time', minutes(recipe.cookMinutes));
	if (recipe.prepMinutes === null && recipe.cookMinutes === null) put('time', minutes(recipe.totalMinutes));
	put('course', recipe.course);
	put('cuisine', recipe.cuisine);
	put('tags', recipe.tags);
	return Object.keys(meta).length ? `---\n${stringify(meta, { lineWidth: 0 })}---\n\n` : '';
}

/** Writes a recipe from a website as Cooklang, marking ingredients and timers in the steps. */
export function toCooklang(recipe: ImportedRecipe): string {
	const ingredients = recipe.ingredients.filter((line) => !isHeading(line)).map(parseIngredientLine);
	const sections = recipe.sections.map((section) => ({ name: section.name, steps: section.steps.map((s) => markTimers(escapeStep(s))).filter(Boolean) }));
	const flat = sections.flatMap((s) => s.steps);
	const { steps, unused } = annotateSteps(flat, ingredients);
	const blocks: string[] = [];
	if (unused.length) {
		blocks.push(`Get ready: ${unused.map((i) => ingredientToken(ingredients[i])).join(', ')}.`);
	}
	let next = 0;
	for (const section of sections) {
		if (section.name) blocks.push(`== ${escapeStep(section.name.replace(/=/g, ' '))} ==`);
		for (let i = 0; i < section.steps.length; i++) blocks.push(steps[next++]);
	}
	return `${frontMatter(recipe)}${blocks.join('\n\n')}\n`;
}
