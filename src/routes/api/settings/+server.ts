import { settingsAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import { readHouseholdSettings } from '#lib/server/services/household.ts';
import type { RecipeStore } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

async function householdView(store: RecipeStore) {
	return { household: await readHouseholdSettings(store) };
}

export const GET: RequestHandler = async ({ locals }) => Response.json(await householdView(locals.app.store));

export const POST: RequestHandler = async ({ locals, request }) => {
	await settingsAction(locals.app.store, authorOf(locals.user), await readJson(request));
	return Response.json(await householdView(locals.app.store));
};
