import { afterEach, describe, expect, it, vi } from 'vitest';
import { seededStore } from '#lib/server/services/test-store.ts';
import type { PantryItem } from '#lib/cooklang/pantry.ts';
import { load } from './+page.server';

type Event = Parameters<typeof load>[0];

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
	vi.useRealTimers();
	await cleanup?.();
	cleanup = null;
});

async function run(files: Record<string, string>) {
	const seeded = await seededStore(files);
	cleanup = seeded.cleanup;
	return (await load({ locals: { app: { store: seeded.store } } } as unknown as Event)) as Exclude<Awaited<ReturnType<typeof load>>, void>;
}

describe('pantry page load', () => {
	it('loads the pantry items and today’s date', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-05T10:00:00Z') });
		const data = await run({
			'config/pantry.conf': '[fridge]\nmilk = { quantity = "1%l", expire = "07.12.2026" }\n\n[cupboard]\nrice = "2%kg"\n'
		});
		expect(data.today).toBe('2026-12-05');
		expect(data.pantry.error).toBeNull();
		expect(data.pantry.items.map((item: PantryItem) => `${item.section}/${item.name}`)).toEqual(['fridge/milk', 'cupboard/rice']);
		expect(data.pantry.items[0].expire).toBe('07.12.2026');
	});

	it('loads an empty pantry', async () => {
		const data = await run({});
		expect(data.pantry).toEqual({ items: [], error: null });
	});

	it('reports a pantry file that is not valid TOML', async () => {
		const data = await run({ 'config/pantry.conf': '[fridge\nmilk = 1\n' });
		expect(data.pantry.items).toEqual([]);
		expect(data.pantry.error).toMatch(/^config\/pantry\.conf is not valid TOML/);
	});
});
