import { recipeUrl } from './api';

// No servings, or 0, gives no parameter.
export function withServings(url: string, servings: number | null): string {
	return servings ? `${url}?servings=${servings}` : url;
}

export function cookUrl(path: string, servings: number | null): string {
	return withServings(recipeUrl(path, '/cook'), servings);
}

export function isWebUrl(value: string | null): value is string {
	try {
		// new URL() throws for null and for the empty string.
		const url = new URL(value as string);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
}
