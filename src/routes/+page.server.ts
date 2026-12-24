import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const { store } = locals.app;
	return { recipes: store.list(), folders: store.folders() };
};
