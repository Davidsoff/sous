import { parseServings } from '#lib/ui/recipe-page.ts';
import type { PageLoad } from './$types';

// The browser reads the servings, so the saved data of a recipe opens offline at any number of servings.
export const load: PageLoad = ({ data, url }) => ({ ...data, servings: parseServings(url.searchParams.get('servings')) });
