import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { config, store } = locals.app;
	const recipe = await store.get(params.path);
	if (!recipe) error(404, `${params.path} does not exist`);
	return {
		path: recipe.summary.path,
		text: recipe.text,
		parsed: recipe.parsed,
		summary: recipe.summary,
		folders: store.folders(),
		maxImageBytes: config.maxImageBytes
	};
};
