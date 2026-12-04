import { decodeEntities, jsonLdBlocks, metaContent, plainText } from './html';

export interface ImportedSection {
	name: string | null;
	steps: string[];
}

/** A recipe as websites describe it, before it becomes Cooklang. */
export interface ImportedRecipe {
	title: string | null;
	description: string | null;
	author: string | null;
	sourceName: string | null;
	sourceUrl: string | null;
	image: string | null;
	servings: string | null;
	prepMinutes: number | null;
	cookMinutes: number | null;
	totalMinutes: number | null;
	course: string | null;
	cuisine: string | null;
	tags: string[];
	ingredients: string[];
	sections: ImportedSection[];
}

type Node = Record<string, unknown>;

function isNode(value: unknown): value is Node {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function types(node: Node): string[] {
	const type = node['@type'];
	return (Array.isArray(type) ? type : [type]).filter((t): t is string => typeof t === 'string');
}

/** Finds the first schema.org Recipe, looking through arrays and `@graph`. */
export function findRecipeNode(value: unknown, depth = 0): Node | null {
	if (depth > 6) return null;
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = findRecipeNode(item, depth + 1);
			if (found) return found;
		}
		return null;
	}
	if (!isNode(value)) return null;
	if (types(value).some((t) => t.replace(/^.*[/:]/, '') === 'Recipe')) return value;
	for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
		const found = findRecipeNode(value[key], depth + 1);
		if (found) return found;
	}
	return null;
}

function text(value: unknown): string | null {
	if (typeof value === 'number') return String(value);
	if (typeof value !== 'string') return null;
	return plainText(value) || null;
}

function first(value: unknown): string | null {
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = first(item);
			if (found) return found;
		}
		return null;
	}
	if (isNode(value)) return text(value.name) ?? text(value.url) ?? text(value['@id']);
	return text(value);
}

function list(value: unknown): string[] {
	if (typeof value === 'string') return value.split(',').map((v) => plainText(v)).filter(Boolean);
	if (Array.isArray(value)) return value.flatMap(list);
	const single = first(value);
	return single ? [single] : [];
}

function absolute(url: string | null, base: string): string | null {
	if (!url) return null;
	try {
		const resolved = new URL(url, base);
		return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : null;
	} catch {
		return null;
	}
}

function imageUrl(value: unknown): string | null {
	if (typeof value === 'string') return decodeEntities(value.trim()) || null;
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = imageUrl(item);
			if (found) return found;
		}
		return null;
	}
	if (isNode(value)) return imageUrl(value.url ?? value.contentUrl ?? value['@id']);
	return null;
}

/** Minutes in an ISO 8601 duration like `PT1H30M` or `P0DT0H20M`. */
export function isoMinutes(value: unknown): number | null {
	if (typeof value !== 'string') return null;
	const match = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(value.trim());
	if (!match || value.trim().length < 3) return null;
	const [, days, hours, minutes, seconds] = match.map((m) => Number(m ?? 0));
	const total = days * 1440 + hours * 60 + minutes + seconds / 60;
	return total > 0 ? Math.round(total) : null;
}

function servings(value: unknown): string | null {
	const options = (Array.isArray(value) ? value : [value]).map(text).filter((v): v is string => v !== null);
	return options.find((v) => /\d/.test(v) && /\D/.test(v)) ?? options.find((v) => /\d/.test(v)) ?? options[0] ?? null;
}

function stepTexts(value: unknown): string[] {
	if (typeof value === 'string') {
		return value
			.split(/<\/p>|<br\s*\/?>|\n+/i)
			.map((line) => plainText(line))
			.filter(Boolean);
	}
	if (Array.isArray(value)) return value.flatMap(stepTexts);
	if (isNode(value)) {
		if (value.itemListElement !== undefined) return stepTexts(value.itemListElement);
		const step = text(value.text) ?? text(value.description) ?? text(value.name);
		return step ? [step] : [];
	}
	return [];
}

function sections(value: unknown): ImportedSection[] {
	const result: ImportedSection[] = [];
	const loose: string[] = [];
	const items = Array.isArray(value) ? value.flat(2) : [value];
	for (const item of items) {
		if (isNode(item) && types(item).includes('HowToSection')) {
			if (loose.length) result.push({ name: null, steps: loose.splice(0) });
			result.push({ name: text(item.name), steps: stepTexts(item.itemListElement) });
		} else {
			loose.push(...stepTexts(item));
		}
	}
	if (loose.length) result.push({ name: null, steps: loose });
	return result.filter((s) => s.steps.length > 0);
}

/** Reads the recipe a page describes in JSON-LD, the format search engines use. */
export function findRecipe(html: string, pageUrl: string): ImportedRecipe | null {
	const node = findRecipeNode(jsonLdBlocks(html));
	if (!node) return null;
	const ingredients = (Array.isArray(node.recipeIngredient) ? node.recipeIngredient : Array.isArray(node.ingredients) ? node.ingredients : [])
		.map(text)
		.filter((v): v is string => v !== null);
	const keywords = [...new Set(list(node.keywords).map((k) => k.trim()).filter((k) => k.length <= 40))].slice(0, 12);
	const canonical = absolute(text(node.url), pageUrl);
	return {
		title: text(node.name) ?? metaContent(html, 'og:title'),
		description: text(node.description),
		author: first(node.author),
		sourceName: metaContent(html, 'og:site_name') ?? first(node.publisher),
		sourceUrl: canonical && new URL(canonical).host === new URL(pageUrl).host ? canonical : pageUrl,
		image: absolute(imageUrl(node.image) ?? metaContent(html, 'og:image'), pageUrl),
		servings: servings(node.recipeYield ?? node.yield),
		prepMinutes: isoMinutes(node.prepTime),
		cookMinutes: isoMinutes(node.cookTime),
		totalMinutes: isoMinutes(node.totalTime),
		course: first(node.recipeCategory),
		cuisine: first(node.recipeCuisine),
		tags: keywords,
		ingredients,
		sections: sections(node.recipeInstructions)
	};
}
