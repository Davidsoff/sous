import { error, json } from '@sveltejs/kit';
import { isIsoWeek } from '#lib/cooklang/calendar.ts';
import { readWeek } from '#lib/server/services/plan.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!isIsoWeek(params.week)) error(400, `"${params.week}" is not a week that exists, like 2026-W49`);
	return json(await readWeek(locals.app.store, locals.app.config.plansDir, params.week));
};
