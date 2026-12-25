import type { Draft } from '#lib/ui/import.ts';
import { layoutData } from '../test-layout-data';
import type { PageProps } from './$types';

type Data = PageProps['data'];

export function pageData(overrides: Partial<Data> = {}): Data {
	return {
		...layoutData({ aiEnabled: true }),
		sharedUrl: null,
		origin: 'https://sous.example',
		...overrides
	};
}

export const draft: Draft = {
	text: '>> title: Pie\n\nBake @apples{3}.\n',
	title: 'Pie',
	imageUrl: 'https://recipes.example/pie.jpg',
	warnings: [],
	method: 'structured'
};
