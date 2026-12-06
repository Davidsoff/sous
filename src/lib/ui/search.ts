import type { RecipeSummary } from '../cooklang/types';

export type SortOrder = 'title' | 'time' | 'folder';

export interface LibraryFilter {
	query: string;
	folder: string | null;
	tag: string | null;
	sort: SortOrder;
}

function fold(text: string): string {
	return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

// join() writes null fields as empty strings.
function haystack(recipe: RecipeSummary): string {
	return fold([recipe.title, recipe.description, recipe.folder, recipe.course, recipe.cuisine, ...recipe.tags, ...recipe.ingredients].join('\n'));
}

export function filterRecipes(recipes: RecipeSummary[], filter: LibraryFilter): RecipeSummary[] {
	// Empty words from extra spaces match every recipe, so they need no filter.
	const words = fold(filter.query).split(/\s+/);
	const tag = filter.tag ? fold(filter.tag) : null;
	const matches = recipes.filter((recipe) => {
		if (filter.folder && recipe.folder !== filter.folder && !recipe.folder.startsWith(`${filter.folder}/`)) return false;
		if (tag && !recipe.tags.some((t) => fold(t) === tag)) return false;
		const text = haystack(recipe);
		return words.every((word) => text.includes(word));
	});
	const byTitle = (a: RecipeSummary, b: RecipeSummary) => a.title.localeCompare(b.title);
	switch (filter.sort) {
		case 'time':
			return matches.sort((a, b) => (a.totalTime ?? Infinity) - (b.totalTime ?? Infinity) || byTitle(a, b));
		case 'folder':
			return matches.sort((a, b) => a.folder.localeCompare(b.folder) || byTitle(a, b));
		default:
			return matches.sort(byTitle);
	}
}

export function allTags(recipes: RecipeSummary[]): string[] {
	const tags = new Map<string, string>();
	for (const recipe of recipes) {
		for (const tag of recipe.tags) {
			const key = fold(tag);
			if (!tags.has(key)) tags.set(key, tag);
		}
	}
	return [...tags.values()].sort((a, b) => a.localeCompare(b));
}
