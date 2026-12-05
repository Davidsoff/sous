import { readAisles } from '#lib/server/services/pantry.ts';
import pkg from '../../../package.json' with { type: 'json' };
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({
	aisles: await readAisles(locals.app.store),
	aiModel: locals.app.config.llm.model,
	recipeCount: locals.app.store.list().length,
	version: pkg.version
});
