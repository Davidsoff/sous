import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
import { parserErrors } from './cooklang/parse';
import { baseName, folderOf } from './paths';

export function encodePath(path: string): string {
	return path.split('/').map(encodeURIComponent).join('/');
}

export function isWebUrl(value: string | null): value is string {
	return value !== null && /^https?:\/\//i.test(value);
}

export function summarize(path: string, parsed: ParsedRecipe, image: string | null): RecipeSummary {
	const names = new Set<string>();
	for (const ingredient of parsed.ingredients) {
		if (!ingredient.hidden && !ingredient.isReference) names.add(ingredient.name);
	}
	return {
		path,
		name: baseName(path),
		folder: folderOf(path),
		title: parsed.meta.title ?? baseName(path),
		description: parsed.meta.description,
		tags: parsed.meta.tags,
		image: image ?? (isWebUrl(parsed.meta.image) ? parsed.meta.image : null),
		servings: parsed.meta.servings,
		totalTime: parsed.meta.time.total,
		course: parsed.meta.course,
		cuisine: parsed.meta.cuisine,
		ingredients: [...names],
		hasErrors: parserErrors(parsed).length > 0
	};
}
