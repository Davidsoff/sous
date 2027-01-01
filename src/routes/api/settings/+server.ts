import { settingsAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import type { AppContext } from '#lib/server/context.ts';
import { readHouseholdSettings } from '#lib/server/services/household.ts';
import { picnicStatus } from '#lib/server/supermarket/index.ts';
import type { RequestHandler } from './$types';

async function settingsView({ store, picnic }: AppContext) {
	return { household: await readHouseholdSettings(store), picnic: picnicStatus(picnic) };
}

export const GET: RequestHandler = async ({ locals }) => Response.json(await settingsView(locals.app));

export const POST: RequestHandler = async ({ locals, request }) => {
	await settingsAction(locals.app.store, locals.app.picnic, authorOf(locals.user), await readJson(request));
	return Response.json(await settingsView(locals.app));
};
