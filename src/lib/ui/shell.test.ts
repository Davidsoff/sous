import { describe, expect, it, vi } from 'vitest';
import {
	hidesChrome,
	initials,
	NAV_ITEMS,
	navCurrent,
	SYNC_POLL_BUSY_MS,
	SYNC_POLL_IDLE_MS,
	syncIndicator,
	syncPollDelay,
	watchSync,
	type NavItem,
	type SyncState,
	type SyncWatchEnv
} from './shell';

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

	it('reports being offline before anything else', () => {
		const offline = { tone: 'offline', text: 'Offline', detail: 'Changes can’t be saved until you’re back online.' };
		expect(syncIndicator({ ...base, lastError: 'push rejected' }, false)).toEqual(offline);
		expect(syncIndicator({ ...base, remote: false }, false)).toEqual(offline);
		expect(syncIndicator(base, true)).toEqual({ tone: 'done', text: 'Synced', detail: null });
	});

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

describe('hidesChrome', () => {
	it('hides the app chrome in cook mode only', () => {
		expect(hidesChrome('/cook')).toBe(true);
		expect(hidesChrome('/cook/Mains/Pasta')).toBe(true);
		for (const path of ['/', '/cookbook', '/recipes/cook', '/recipes/Pasta', '/plan']) expect(hidesChrome(path), path).toBe(false);
	});
});

const idle: SyncState = { remote: true, lastError: null, pendingChanges: 0, syncing: false };

describe('syncPollDelay', () => {
	it('checks soon while changes wait or a sync runs', () => {
		expect(SYNC_POLL_BUSY_MS).toBe(5_000);
		expect(SYNC_POLL_IDLE_MS).toBe(60_000);
		expect(syncPollDelay({ ...idle, pendingChanges: 1 })).toBe(SYNC_POLL_BUSY_MS);
		expect(syncPollDelay({ ...idle, syncing: true })).toBe(SYNC_POLL_BUSY_MS);
		expect(syncPollDelay(idle)).toBe(SYNC_POLL_IDLE_MS);
		expect(syncPollDelay({ ...idle, lastError: 'nope' })).toBe(SYNC_POLL_IDLE_MS);
	});
});

describe('watchSync', () => {
	function setup(initial: SyncState = idle) {
		const doc = new EventTarget() as EventTarget & { visibilityState: DocumentVisibilityState };
		doc.visibilityState = 'visible';
		const win = new EventTarget();
		const timers = new Map<number, { run: () => void; ms: number }>();
		let next = 0;
		const responses: Array<SyncState | Error> = [];
		const load = vi.fn(async () => {
			const response = responses.shift() ?? idle;
			if (response instanceof Error) throw response;
			return response;
		});
		const onChange = vi.fn();
		const env: SyncWatchEnv = {
			document: doc as unknown as SyncWatchEnv['document'],
			window: win as unknown as SyncWatchEnv['window'],
			load,
			setTimeout: (run, ms) => {
				timers.set(++next, { run, ms });
				return next;
			},
			clearTimeout: (handle) => timers.delete(handle as number)
		};
		const stop = watchSync(env, initial, onChange);
		const delays = () => [...timers.values()].map((timer) => timer.ms);
		const flush = async () => {
			for (let i = 0; i < 5; i++) await Promise.resolve();
		};
		async function tick() {
			const [id, timer] = [...timers.entries()][0];
			timers.delete(id);
			timer.run();
			await flush();
		}
		return { doc, win, timers, delays, load, onChange, stop, tick, flush, responses };
	}

	it('waits on one timer, sooner while the initial state has pending changes', () => {
		expect(setup().delays()).toEqual([SYNC_POLL_IDLE_MS]);
		expect(setup({ ...idle, pendingChanges: 2 }).delays()).toEqual([SYNC_POLL_BUSY_MS]);
	});

	it('loads the status when the timer fires, reports it and schedules the next check', async () => {
		const watch = setup();
		watch.responses.push({ ...idle, pendingChanges: 1 }, idle);
		await watch.tick();
		expect(watch.onChange).toHaveBeenLastCalledWith({ ...idle, pendingChanges: 1 });
		expect(watch.delays()).toEqual([SYNC_POLL_BUSY_MS]);
		await watch.tick();
		expect(watch.onChange).toHaveBeenLastCalledWith(idle);
		expect(watch.delays()).toEqual([SYNC_POLL_IDLE_MS]);
		expect(watch.load).toHaveBeenCalledTimes(2);
	});

	it('keeps the last state when a check fails, and tries again later', async () => {
		const watch = setup({ ...idle, pendingChanges: 1 });
		watch.responses.push(new Error('offline'));
		await watch.tick();
		expect(watch.onChange).not.toHaveBeenCalled();
		expect(watch.delays()).toEqual([SYNC_POLL_BUSY_MS]);
	});

	it('stops polling while the tab is hidden and checks right away when it comes back', async () => {
		const watch = setup();
		watch.doc.visibilityState = 'hidden';
		watch.doc.dispatchEvent(new Event('visibilitychange'));
		expect(watch.timers.size).toBe(0);
		expect(watch.load).not.toHaveBeenCalled();

		watch.doc.visibilityState = 'visible';
		watch.doc.dispatchEvent(new Event('visibilitychange'));
		expect(watch.load).toHaveBeenCalledTimes(1);
		expect(watch.timers.size).toBe(0);
		await watch.flush();
		expect(watch.onChange).toHaveBeenCalledWith(idle);
		expect(watch.delays()).toEqual([SYNC_POLL_IDLE_MS]);
	});

	it('does not schedule a check after a load that finishes while hidden', async () => {
		const watch = setup();
		watch.win.dispatchEvent(new Event('focus'));
		watch.doc.visibilityState = 'hidden';
		await watch.flush();
		expect(watch.onChange).toHaveBeenCalledTimes(1);
		expect(watch.timers.size).toBe(0);
	});

	it('checks on focus, one request at a time', async () => {
		const watch = setup();
		watch.win.dispatchEvent(new Event('focus'));
		watch.doc.dispatchEvent(new Event('visibilitychange'));
		watch.win.dispatchEvent(new Event('focus'));
		expect(watch.load).toHaveBeenCalledTimes(1);
		await watch.flush();
		expect(watch.delays()).toEqual([SYNC_POLL_IDLE_MS]);
		watch.win.dispatchEvent(new Event('focus'));
		expect(watch.load).toHaveBeenCalledTimes(2);
		expect(watch.timers.size).toBe(0);
	});

	it('stops: clears the timer, ignores late answers and events', async () => {
		const watch = setup();
		watch.win.dispatchEvent(new Event('focus'));
		watch.stop();
		await watch.flush();
		expect(watch.onChange).not.toHaveBeenCalled();
		expect(watch.timers.size).toBe(0);
		watch.win.dispatchEvent(new Event('focus'));
		watch.doc.dispatchEvent(new Event('visibilitychange'));
		expect(watch.load).toHaveBeenCalledTimes(1);
	});

	it('removes the listeners it added when it stops', () => {
		const watch = setup();
		const docRemove = vi.spyOn(watch.doc, 'removeEventListener');
		const winRemove = vi.spyOn(watch.win, 'removeEventListener');
		watch.stop();
		expect(docRemove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
		expect(winRemove).toHaveBeenCalledWith('focus', expect.any(Function));
	});

	it('clears a pending timer on stop', () => {
		const watch = setup();
		expect(watch.timers.size).toBe(1);
		watch.stop();
		expect(watch.timers.size).toBe(0);
	});
});
