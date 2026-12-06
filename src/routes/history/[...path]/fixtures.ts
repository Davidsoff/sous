import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import type { PageProps } from './$types';

export const current = `---
title: Pancakes
---
Whisk @flour{200%g} with @milk{300%ml}.
`;

export const older = `---
title: Pancakes
---
Whisk @flour{200%g} with @milk{250%ml}.
`;

export const history = [
	{
		hash: 'aaaaaaa1111111111111111111111111111111111',
		author: 'Ada',
		email: 'ada@example.com',
		date: '2026-12-04T09:00:00Z',
		message: 'More milk'
	},
	{
		hash: 'bbbbbbb2222222222222222222222222222222222',
		author: 'Bob',
		email: 'bob@example.com',
		date: '2026-11-20T18:30:00Z',
		message: 'Add Pancakes'
	}
];

export function pageData(versions = history): PageProps['data'] {
	return {
		user: { name: 'Ada', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		path: 'Breakfast/Pancakes',
		title: 'Pancakes',
		text: current,
		history: versions
	} as PageProps['data'];
}

export function revisions(url: string): Response {
	const rev = new URL(url, 'http://x').searchParams.get('rev');
	const text = rev === history[0].hash ? current : rev === history[1].hash ? older : null;
	if (text === null) return Response.json({ message: 'Unknown version' }, { status: 404 });
	return Response.json({ text, parsed: parseRecipe(text) });
}
