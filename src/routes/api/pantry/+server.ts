import { json } from '@sveltejs/kit';
import { pantryAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import { readAisles, readPantry } from '#lib/server/services/pantry.ts';
import type { RequestHandler } from './$types';

async function view(store: App.Locals['app']['store']) {
	return { pantry: await readPantry(store), aisles: await readAisles(store) };
}

export const GET: RequestHandler = async ({ locals }) => json(await view(locals.app.store));

export const POST: RequestHandler = async ({ locals, request }) => {
	await pantryAction(locals.app.store, authorOf(locals.user), await readJson(request));
	return json(await view(locals.app.store));
};
