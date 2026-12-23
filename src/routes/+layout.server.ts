import { dev } from '$app/env';
import { isoWeek } from '#lib/cooklang/calendar.ts';
import { VARIANTS, type Proto, type Variant } from '#lib/prototype/variants.ts';
import { readWeek } from '#lib/server/services/plan.ts';
import { localIsoDate } from '#lib/ui/plan.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, depends, url, cookies }) => {
	depends('sous:sync');
	// PROTOTYPE (sous-69f): only in the dev server. ?variant=A, B, C or off; a cookie keeps the choice.
	let prototype: Proto | undefined;
	// The load tests call this without a URL.
	if (dev && (url as URL | undefined)) {
		const asked = url.searchParams.get('variant');
		if (asked) cookies.set('sous-proto', asked, { path: '/' });
		const variant = asked ?? cookies.get('sous-proto') ?? '';
		if (Object.hasOwn(VARIANTS, variant)) {
			const today = localIsoDate();
			const { store, config } = locals.app;
			prototype = { variant: variant as Variant, week: await readWeek(store, config.plansDir, isoWeek(today)), today };
		}
	}
	return {
		user: { name: locals.user.name, email: locals.user.email },
		aiEnabled: locals.app.importer.textModel !== null,
		sync: locals.app.store.syncStatus(),
		...(prototype && { proto: prototype })
	};
};
