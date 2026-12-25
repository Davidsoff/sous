import { supermarketAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import { basketReview } from '#lib/server/supermarket/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) =>
	Response.json(await basketReview(locals.app.store, locals.app, params.supermarket));

export const POST: RequestHandler = async ({ locals, params, request }) =>
	Response.json(await supermarketAction(locals.app.store, locals.app, authorOf(locals.user), params.supermarket, await readJson(request)));
