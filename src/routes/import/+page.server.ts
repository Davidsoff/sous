import { sharedUrl } from '#lib/ui/import.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	return {
		sharedUrl: sharedUrl(url.searchParams),
		origin: url.origin
	};
};
