import { json } from '@sveltejs/kit';
import { readWeek } from '#lib/server/services/plan.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
	return json(await readWeek(locals.app.store, locals.app.config.plansDir, params.week));
};
