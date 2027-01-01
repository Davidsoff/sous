import type { ParsedRecipe, RecipeSummary } from '../cooklang/types';
import { isWebUrl } from '../cooklang/url';
import { parserErrors } from './cooklang/parse';
import { baseName, folderOf } from './paths';

export function encodePath(path: string): string {
	return path
		.split('/')
		.map((part) => encodeURIComponent(part))
		.join('/');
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
		yield: parsed.meta.yield,
		totalTime: parsed.meta.time.total,
		course: parsed.meta.course,
		cuisine: parsed.meta.cuisine,
		ingredients: [...names],
		hasErrors: parserErrors(parsed).length > 0
	};
}
