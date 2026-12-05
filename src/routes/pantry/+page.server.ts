import { readPantry } from '#lib/server/services/pantry.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	return { pantry: await readPantry(locals.app.store), today: new Date().toISOString().slice(0, 10) };
};
