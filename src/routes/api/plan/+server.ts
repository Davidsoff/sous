import { planAction } from '#lib/server/api/actions.ts';
import { authorOf } from '#lib/server/auth.ts';
import { readJson } from '#lib/server/input.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	await planAction(locals.app.store, authorOf(locals.user), locals.app.config.plansDir, await readJson(request));
	return Response.json({ ok: true });
};
