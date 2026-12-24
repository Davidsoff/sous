import { readCurrentWeeks } from '#lib/server/services/plan.ts';
import { localIsoDate } from '#lib/ui/plan.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { store, config } = locals.app;
	return {
		recipes: store.list(),
		folders: store.folders(),
		currentWeeks: await readCurrentWeeks(store, config.plansDir),
		today: localIsoDate()
	};
};
