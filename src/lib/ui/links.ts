import { recipeUrl } from './api';

export { isWebUrl } from '../cooklang/url';

// No servings, or 0, gives no parameter.
export function withServings(url: string, servings: number | null): string {
	return servings ? `${url}?servings=${String(servings)}` : url;
}

export function cookUrl(path: string, servings: number | null): string {
	return withServings(recipeUrl(path, '/cook'), servings);
}
