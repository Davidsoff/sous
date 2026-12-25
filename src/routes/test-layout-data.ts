import type { LayoutData } from './$types';

// The data of the root layout load, which each page gets with its own data.
export function layoutData(overrides: Partial<LayoutData> = {}): LayoutData {
	return {
		user: { name: 'Ada Lovelace', email: 'ada@example.com' },
		aiEnabled: false,
		sync: { remote: true, lastSync: null, lastError: null, pendingChanges: 0, syncing: false },
		today: '2026-12-24',
		currentWeeks: { weeks: [], error: null },
		...overrides
	};
}
