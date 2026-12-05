import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	user: { name: locals.user.name, email: locals.user.email },
	aiEnabled: locals.app.importer.textModel !== null,
	sync: locals.app.store.syncStatus()
});
