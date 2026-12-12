import { settingsAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import { readHouseholdSettings } from '#lib/server/services/household.ts';
import type { RequestHandler } from './$types';

async function view(store: App.Locals['app']['store']) {
	return { household: await readHouseholdSettings(store) };
}

export const GET: RequestHandler = async ({ locals }) => Response.json(await view(locals.app.store));

export const POST: RequestHandler = async ({ locals, request }) => {
	await settingsAction(locals.app.store, authorOf(locals.user), await readJson(request));
	return Response.json(await view(locals.app.store));
};
