import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	return {
		folders: locals.app.store.folders(),
		maxImageBytes: locals.app.config.maxImageBytes,
		draft: url.searchParams.get('draft') === '1'
	};
};
