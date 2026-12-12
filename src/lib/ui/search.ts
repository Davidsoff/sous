import type { RecipeSummary } from '../cooklang/types';

export type SortOrder = 'title' | 'time' | 'folder';

export interface LibraryFilter {
	query: string;
	folder: string | null;
	tag: string | null;
	sort: SortOrder;
}

function fold(text: string): string {
	return text.normalize('NFD').replaceAll(/\p{M}/gv, '').toLowerCase();
}

export interface SearchEntry {
	recipe: RecipeSummary;
	text: string;
	tags: string[];
}

// join() writes null fields as empty strings.
export function searchIndex(recipes: RecipeSummary[]): SearchEntry[] {
	return recipes.map((recipe) => {
		return {
			recipe,
			text: fold(
				[recipe.title, recipe.description, recipe.folder, recipe.course, recipe.cuisine, ...recipe.tags, ...recipe.ingredients].join('\n')
			),
			tags: recipe.tags.map((tag) => fold(tag))
		};
	});
}

export function filterRecipes(index: SearchEntry[], filter: LibraryFilter): RecipeSummary[] {
	// Empty words from extra spaces match every recipe, so they need no filter.
	const words = fold(filter.query).split(/\s+/v);
	const tag = filter.tag ? fold(filter.tag) : null;
	const matches = index
		.filter(({ recipe, text, tags }) => {
			if (filter.folder && recipe.folder !== filter.folder && !recipe.folder.startsWith(`${filter.folder}/`)) return false;
			if (tag && !tags.includes(tag)) return false;
			return words.every((word) => text.includes(word));
		})
		.map(({ recipe }) => recipe);
	const byTitle = (a: RecipeSummary, b: RecipeSummary) => a.title.localeCompare(b.title);
	switch (filter.sort) {
		case 'time': {
			return matches.toSorted((a, b) => (a.totalTime ?? Infinity) - (b.totalTime ?? Infinity) || byTitle(a, b));
		}
		case 'folder': {
			return matches.toSorted((a, b) => a.folder.localeCompare(b.folder) || byTitle(a, b));
		}
		default: {
			return matches.toSorted(byTitle);
		}
	}
}

export function allTags(recipes: RecipeSummary[]): string[] {
	const seen = new Set<string>();
	const tags: string[] = [];
	for (const recipe of recipes) {
		for (const tag of recipe.tags) {
			const key = fold(tag);
			if (seen.has(key)) continue;
			seen.add(key);
			tags.push(tag);
		}
	}
	return tags.toSorted((a, b) => a.localeCompare(b));
}
