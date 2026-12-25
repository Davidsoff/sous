import { parseRecipe } from '#lib/server/cooklang/parse.ts';
import type { PageProps } from './$types';

const current = `---
title: Pancakes
---
Whisk @flour{200%g} with @milk{300%ml}.
`;

export const older = `---
title: Pancakes
---
Whisk @flour{200%g} with @milk{250%ml}.
`;

type Version = PageProps['data']['history'][number];

export const history: [Version, Version] = [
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

export function pageData(versions: Version[] = history): PageProps['data'] {
	return {
		user: { name: 'Ada', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: false, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		currentWeeks: { weeks: [], error: null },
		today: '2026-12-24',
		path: 'Breakfast/Pancakes',
		title: 'Pancakes',
		text: current,
		history: versions
	};
}

export function revisions(url: string): Response {
	const { searchParams } = new URL(url, 'https://example.test');
	const rev = searchParams.get('rev');
	let text: string | null = null;
	if (rev === history[0].hash) text = current;
	else if (rev === history[1].hash) text = older;
	return text === null
		? Response.json({ message: 'Unknown version' }, { status: 404 })
		: Response.json({ text, parsed: parseRecipe(text) });
}
