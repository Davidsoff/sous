import { readCurrentWeeks } from '#lib/server/services/plan.ts';
import { localIsoDate } from '#lib/ui/plan.ts';
import type { LayoutServerLoad } from './$types';

// SvelteKit reruns this load when a value that it reads changes, so the week is fresh on each page. The data request of a
// recipe page then has the same URL from each page, and the service worker finds its saved copy offline.
export const load: LayoutServerLoad = async ({ locals, depends, route: { id: _id }, params: { path: _path } }) => {
	const { store, config, importer } = locals.app;
	depends('sous:sync');
	return {
		user: { name: locals.user.name, email: locals.user.email },
		aiEnabled: importer.textModel !== null,
		sync: store.syncStatus(),
		today: localIsoDate(),
		currentWeeks: await readCurrentWeeks(store, config.plansDir)
	};
};
