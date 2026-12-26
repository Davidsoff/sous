import { readHouseholdSettings } from '#lib/server/services/household.ts';
import { readAisles } from '#lib/server/services/pantry.ts';
import { picnicStatus, supermarketChoices } from '#lib/server/supermarket/index.ts';
import package_ from '../../../package.json' with { type: 'json' };
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	return {
		aisles: await readAisles(locals.app.store),
		household: await readHouseholdSettings(locals.app.store),
		supermarkets: await supermarketChoices(locals.app.store),
		picnic: picnicStatus(locals.app.picnic),
		aiModel: locals.app.config.llm.model,
		recipeCount: locals.app.store.list().length,
		version: package_.version
	};
};
