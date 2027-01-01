import { defined } from './defined';

// The aisle of a shopping item that the aisle list does not name.
export const OTHER_AISLE = 'Other';

export interface AisleCategory {
	name: string;
	// The common name first, then its synonyms.
	items: string[][];
}

export interface AisleMatch {
	category: string;
	commonName: string;
	categoryIndex: number;
	itemIndex: number;
}

export function stripComment(line: string): string {
	const index = line.indexOf('//');
	return (index === -1 ? line : line.slice(0, index)).trim();
}

// The text between [ and ], not trimmed, or null when the line is not a header.
export function aisleHeader(line: string): string | null {
	return /^\[.*\]$/v.test(line) ? line.slice(1, -1) : null;
}

export function aisleNames(line: string): string[] {
	return line
		.split('|')
		.map((name) => name.trim())
		.filter(Boolean);
}

// CookCLI's `aisle.conf`: `[category]` headers, one ingredient per line, synonyms after `|`.
export function parseAisle(text: string): AisleCategory[] {
	const categories: AisleCategory[] = [];
	let current: AisleCategory | null = null;
	for (const rawLine of text.split(/\r?\n/v)) {
		const line = stripComment(rawLine);
		// An empty `[]` is not a header.
		const header = aisleHeader(line);
		if (header) {
			current = { name: header.trim(), items: [] };
			categories.push(current);
			continue;
		}
		if (!current) continue;
		const names = aisleNames(line);
		if (names.length > 0) current.items.push(names);
	}
	return categories;
}

export function serializeAisle(categories: AisleCategory[]): string {
	return categories
		.map((category) => [`[${category.name}]`, ...category.items.map((names) => names.join('|'))].join('\n'))
		.join('\n\n')
		.concat(categories.length > 0 ? '\n' : '');
}

export function normalizeName(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replaceAll(/[\s_]+/gv, ' ');
}

export type AisleIndex = Map<string, AisleMatch>;

export function indexAisle(categories: AisleCategory[]): AisleIndex {
	const index: AisleIndex = new Map();
	for (const [categoryIndex, category] of categories.entries()) {
		for (const [itemIndex, names] of category.items.entries()) {
			// aisleNames never gives an empty list.
			const commonName = defined(names[0]);
			for (const name of names) {
				const key = normalizeName(name);
				if (!index.has(key)) {
					index.set(key, { category: category.name, commonName, categoryIndex, itemIndex });
				}
			}
		}
	}
	return index;
}

export function matchAisle(index: AisleIndex, ingredient: string): AisleMatch | null {
	return index.get(normalizeName(ingredient)) ?? null;
}

// The common name and the synonyms of an ingredient. An ingredient that the aisle list does not have gives only its own name.
export function ingredientNames(categories: AisleCategory[], ingredient: string): string[] {
	const key = normalizeName(ingredient);
	const listed = categories.flatMap((category) => category.items).find((names) => names.some((name) => normalizeName(name) === key));
	return listed ?? [ingredient];
}

// Moves it out of any other category first.
export function assignAisle(categories: AisleCategory[], ingredient: string, category: string): AisleCategory[] {
	const key = normalizeName(ingredient);
	let moved: string[] = [ingredient.trim()];
	const without = categories.map((c) => {
		return {
			name: c.name,
			items: c.items.filter((names) => {
				const isHit = names.some((n) => normalizeName(n) === key);
				if (isHit) moved = names;
				return !isHit;
			})
		};
	});
	const target = without.find((c) => normalizeName(c.name) === normalizeName(category));
	if (target) {
		target.items.push(moved);
	} else {
		without.push({ name: category.trim(), items: [moved] });
	}
	return without;
}
