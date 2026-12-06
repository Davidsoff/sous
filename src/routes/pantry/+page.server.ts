import { readPantry } from '#lib/server/services/pantry.ts';
import { localIsoDate } from '#lib/ui/plan.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	return { pantry: await readPantry(locals.app.store), today: localIsoDate() };
};
