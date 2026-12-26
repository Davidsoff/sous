import { pantryAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import { pantryView } from '#lib/server/services/pantry.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => Response.json(await pantryView(locals.app.store));

export const POST: RequestHandler = async ({ locals, request }) =>
	Response.json(await pantryAction(locals.app.store, authorOf(locals.user), await readJson(request)));
