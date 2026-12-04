import { describe, expect, it } from 'vitest';
import { initials, NAV_ITEMS, navCurrent, syncIndicator, type NavItem, type SyncState } from './shell';

const item = (href: string): NavItem => NAV_ITEMS.find((entry) => entry.href === href)!;

describe('NAV_ITEMS', () => {
	it('lists the primary sections in order', () => {
		expect(NAV_ITEMS.map((entry) => [entry.label, entry.href, entry.icon])).toEqual([
			['Recipes', '/', 'recipes'],
			['Plan', '/plan', 'plan'],
			['Shopping', '/shopping', 'shopping'],
			['Pantry', '/pantry', 'pantry'],
			['Import', '/import', 'import'],
			['Settings', '/settings', 'settings']
		]);
	});
});

describe('navCurrent', () => {
	it('marks the link to the page you are on', () => {
		expect(navCurrent(item('/'), '/')).toBe('page');
		expect(navCurrent(item('/plan'), '/plan')).toBe('page');
	});

	it('marks the section of a page below it', () => {
		expect(navCurrent(item('/plan'), '/plan/2026-W49')).toBe('true');
		expect(navCurrent(item('/settings'), '/settings/aisles')).toBe('true');
	});

	it('puts recipe pages, the editor and cook mode under Recipes', () => {
		for (const path of ['/recipes/Pasta', '/recipes/Dinner/Soup', '/new', '/edit/Pasta', '/cook/Pasta', '/history/Pasta']) {
			expect(navCurrent(item('/'), path), path).toBe('true');
		}
	});

	it('leaves other links alone', () => {
		expect(navCurrent(item('/'), '/plan')).toBeUndefined();
		expect(navCurrent(item('/'), '/recipesque')).toBeUndefined();
		expect(navCurrent(item('/'), '/newer')).toBeUndefined();
		expect(navCurrent(item('/plan'), '/')).toBeUndefined();
		expect(navCurrent(item('/plan'), '/planner')).toBeUndefined();
		expect(navCurrent(item('/shopping'), '/plan')).toBeUndefined();
	});

	it('works for an item without extra sections', () => {
		expect(navCurrent({ href: '/x', label: 'X', icon: 'plus' }, '/x/y')).toBe('true');
		expect(navCurrent({ href: '/x', label: 'X', icon: 'plus' }, '/y')).toBeUndefined();
	});
});

describe('initials', () => {
	it('takes the first letters of the first and last name', () => {
		expect(initials('Ada Lovelace')).toBe('AL');
		expect(initials('  jean   claude van damme ')).toBe('JD');
	});

	it('takes one letter from a single name', () => {
		expect(initials('cook')).toBe('C');
	});

	it('falls back to a question mark', () => {
		expect(initials('')).toBe('?');
		expect(initials('   ')).toBe('?');
	});
});

describe('syncIndicator', () => {
	const base: SyncState = { remote: true, lastError: null, pendingChanges: 0, syncing: false };

	it('reports a failed sync first, with the error', () => {
		expect(syncIndicator({ ...base, lastError: 'push rejected', syncing: true, pendingChanges: 2 })).toEqual({
			tone: 'error',
			text: 'Sync failed',
			detail: 'push rejected'
		});
	});

	it('says when a sync is running', () => {
		expect(syncIndicator({ ...base, syncing: true, pendingChanges: 2 })).toEqual({ tone: 'busy', text: 'Syncing…', detail: null });
	});

	it('counts pending changes', () => {
		expect(syncIndicator({ ...base, pendingChanges: 1 })).toEqual({
			tone: 'pending',
			text: '1 change pending',
			detail: 'Your latest edits will be committed and pushed shortly.'
		});
		expect(syncIndicator({ ...base, pendingChanges: 3 })?.text).toBe('3 changes pending');
	});

	it('does not promise a push without a remote', () => {
		expect(syncIndicator({ ...base, remote: false, pendingChanges: 2 })).toEqual({
			tone: 'pending',
			text: '2 changes pending',
			detail: 'Your latest edits will be committed shortly.'
		});
	});

	it('says synced when a remote is set up and nothing waits', () => {
		expect(syncIndicator(base)).toEqual({ tone: 'done', text: 'Synced', detail: null });
	});

	it('says nothing without a remote and nothing waiting', () => {
		expect(syncIndicator({ ...base, remote: false })).toBeNull();
	});
});
