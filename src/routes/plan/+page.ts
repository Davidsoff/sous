import { redirect } from '@sveltejs/kit';
import { currentWeek, planUrl } from '#lib/ui/plan.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = () => {
	redirect(307, planUrl(currentWeek()));
};
