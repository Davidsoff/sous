import { afterEach, describe, expect, it } from 'vitest';
import { seededStore } from '#lib/server/services/test-store.ts';
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	await cleanup?.();
	cleanup = null;
});

async function run(files: Record<string, string>) {
	const seeded = await seededStore(files);
	cleanup = seeded.cleanup;
	return (await load({ locals: { app: { store: seeded.store } } } as unknown as Event)) as Exclude<Awaited<ReturnType<typeof load>>, void>;
}

describe('shopping page load', () => {
	it('loads the list, the aisles and the servings of listed recipes', async () => {
		const data = await run({
			'Pasta.cook': '---\nservings: 2\n---\nCook @spaghetti{200%g}.\n',
			'Soup.cook': '---\nservings: 4\n---\nBoil @carrots{4}.\n',
			'.shopping-list': './Pasta{4%servings}\nmilk{1%l}\n',
			'config/aisle.conf': '[produce]\ncarrots\n\n[dairy]\nmilk\n'
		});
		expect(data.aisles).toEqual(['produce', 'dairy']);
		expect(data.servings).toEqual({ Pasta: 2 });
		expect(data.view.entries.map((entry: { label: string }) => entry.label)).toEqual(['Pasta', 'milk']);
		expect(data.view.groups.map((group: { name: string }) => group.name)).toEqual(['dairy', 'Other']);
	});

	it('loads an empty list', async () => {
		const data = await run({});
		expect(data).toEqual({ view: { entries: [], groups: [], atHome: [], missing: [], warnings: [] }, aisles: [], servings: {} });
	});
});
