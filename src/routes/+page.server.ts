import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	return {
		recipes: locals.app.store.list(),
		folders: locals.app.store.folders()
	};
};
