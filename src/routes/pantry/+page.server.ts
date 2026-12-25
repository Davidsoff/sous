import { readPantry } from '#lib/server/services/pantry.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({ pantry: await readPantry(locals.app.store) });
