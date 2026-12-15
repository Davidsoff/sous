import { shoppingAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import { shoppingView } from '#lib/server/shopping/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => Response.json(await shoppingView(locals.app.store));

export const POST: RequestHandler = async ({ locals, request }) =>
	Response.json(await shoppingAction(locals.app.store, authorOf(locals.user), await readJson(request)));
