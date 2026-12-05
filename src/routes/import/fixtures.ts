import type { Draft } from '#lib/ui/import.ts';
import type { PageProps } from './$types';

type Data = PageProps['data'];

export function pageData(overrides: Partial<Data> = {}): Data {
	return {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: true,
		sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		sharedUrl: null,
		origin: 'https://sous.example',
		...overrides
	} as Data;
}

export const draft: Draft = {
	text: '>> title: Pie\n\nBake @apples{3}.\n',
	title: 'Pie',
	imageUrl: 'https://recipes.example/pie.jpg',
	warnings: [],
	method: 'structured'
};
