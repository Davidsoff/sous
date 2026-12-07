import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecipe } from '../server/cooklang/parse';
import {
	askNotificationPermission,
	didBeep as beep,
	browserAlarmEnvironment,
	clampStep,
	exitUrl,
	keepScreenOn,
	didNotify as notify,
	ringAlarm,
	stepIngredientKeys,
	stepKey,
	timerName,
	didVibrate as vibrate,
	type AlarmEnvironment,
	type NotificationApi,
	type Permission,
	type WakeLockEnvironment
} from './cook';
import { allSteps, ingredientRows } from './recipe-view';

describe('exitUrl', () => {
	it('links back to the recipe, keeping the servings', () => {
		expect(exitUrl('Mains/Pasta Bake', null)).toBe('/recipes/Mains/Pasta%20Bake');
		expect(exitUrl('Soup', 6)).toBe('/recipes/Soup?servings=6');
	});
});

describe('clampStep', () => {
	it('keeps the index inside the steps', () => {
		expect(clampStep(-1, 3)).toBe(0);
		expect(clampStep(0, 3)).toBe(0);
		expect(clampStep(2, 3)).toBe(2);
		expect(clampStep(3, 3)).toBe(2);
		expect(clampStep(5, 0)).toBe(0);
		expect(clampStep(-2, 0)).toBe(0);
	});
});

describe('stepKey', () => {
	it('maps the arrow keys', () => {
		expect(stepKey({ key: 'ArrowLeft' })).toBe('previous');
		expect(stepKey({ key: 'ArrowRight' })).toBe('next');
		expect(stepKey({ key: 'ArrowUp' })).toBeNull();
		expect(stepKey({ key: 'a', target: null })).toBeNull();
	});

	it('ignores keys with a modifier or already handled', () => {
		for (const module_ of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'defaultPrevented']) {
			expect(stepKey({ key: 'ArrowRight', [module_]: true }), module_).toBeNull();
		}
	});

	it('ignores keys typed into a field', () => {
		for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
			expect(stepKey({ key: 'ArrowRight', target: { tagName } as unknown as EventTarget }), tagName).toBeNull();
		}
		expect(stepKey({ key: 'ArrowLeft', target: { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget })).toBeNull();
		for (const target of [{ isContentEditable: true }, { tagName: '', isContentEditable: true }])
			expect(stepKey({ key: 'ArrowLeft', target: target as unknown as EventTarget })).toBe('previous');
		expect(stepKey({ key: 'ArrowLeft', target: { tagName: 'BUTTON', isContentEditable: false } as unknown as EventTarget })).toBe(
			'previous'
		);
		expect(stepKey({ key: 'ArrowLeft', target: {} as EventTarget })).toBe('previous');
	});
});

describe('stepIngredientKeys', () => {
	it('names the ingredient rows a step uses', () => {
		const recipe = parseRecipe('Whisk @Flour{200%g} with @milk{250%ml}.\n\nAdd @flour{50%g} and @salt{}(optional).\n\nRest.\n');
		const steps = allSteps(recipe);
		const rows = ingredientRows(recipe, 1, 'original').map((row) => row.key);
		const first = stepIngredientKeys(recipe, steps.at(0)!.step);
		expect([...first]).toEqual(['flour||false', 'milk||false']);
		for (const key of first) expect(rows).toContain(key);
		expect([...stepIngredientKeys(recipe, steps.at(1)!.step)]).toEqual(['flour||false', 'salt||false']);
		expect(stepIngredientKeys(recipe, steps.at(2)!.step).size).toBe(0);
	});

	it('gives the same keys as the ingredient rows, also for references and optional ingredients', () => {
		const recipe = parseRecipe('Mix @?Sugar{1%tbsp} and @./Sauces/Syrup{2%tbsp}.\n\nAdd @sugar{1%tsp}.\n');
		const rows = ingredientRows(recipe, 1, 'original').map((row) => row.key);
		const keys = allSteps(recipe).flatMap(({ step }) => [...stepIngredientKeys(recipe, step)]);
		expect(keys.length).toBeGreaterThan(2);
		for (const key of keys) expect(rows).toContain(key);
	});
});

describe('timerName', () => {
	it('names a timer by its name or its length and its step', () => {
		expect(timerName('pasta', '10 minutes', 2)).toBe('pasta (step 2)');
		expect(timerName('  ', '10 minutes', 3)).toBe('10 minutes (step 3)');
		expect(timerName(null, '5 minutes', 1)).toBe('5 minutes (step 1)');
	});
});

function notificationApi(permission: Permission, answer: Permission | Error = 'granted') {
	const shown: { title: string; options?: unknown }[] = [];
	const Api = function (this: unknown, title: string, options?: unknown) {
		shown.push({ title, options });
	} as unknown as NotificationApi & { mock: typeof shown };
	const requestPermission = vi.fn(async () => {
		if (answer instanceof Error) throw answer;
		return answer;
	});
	Api.permission = permission;
	Api.requestPermission = requestPermission;
	return { Api, shown, requestPermission };
}

describe('askNotificationPermission', () => {
	it('reports unsupported browsers', async () => {
		expect(await askNotificationPermission({})).toBe('unsupported');
	});

	it('asks only while undecided', async () => {
		const { Api, requestPermission } = notificationApi('default');
		expect(await askNotificationPermission({ Notification: Api })).toBe('granted');
		expect(requestPermission).toHaveBeenCalledTimes(1);

		const denied = notificationApi('denied');
		expect(await askNotificationPermission({ Notification: denied.Api })).toBe('denied');
		expect(denied.requestPermission).not.toHaveBeenCalled();
	});

	it('treats a failed request as denied', async () => {
		const { Api } = notificationApi('default', new Error('blocked'));
		expect(await askNotificationPermission({ Notification: Api })).toBe('denied');
	});
});

describe('notify', () => {
	it('shows a notification only with permission', () => {
		const granted = notificationApi('granted');
		expect(notify({ Notification: granted.Api }, 'Pasta is done', 'Pasta bake')).toBe(true);
		expect(granted.shown).toEqual([{ title: 'Pasta is done', options: { body: 'Pasta bake', tag: 'sous-timer-Pasta is done' } }]);

		const denied = notificationApi('denied');
		expect(notify({ Notification: denied.Api }, 'Pasta is done', '')).toBe(false);
		expect(denied.shown).toEqual([]);
		expect(notify({}, 'x', '')).toBe(false);
	});

	it('survives a browser that throws on new Notification', () => {
		const Throwing = function () {
			throw new TypeError('Illegal constructor');
		} as unknown as NotificationApi;
		Throwing.permission = 'granted';
		expect(notify({ Notification: Throwing }, 'x', '')).toBe(false);
	});
});

function audio() {
	const calls: string[] = [];
	const oscillator = {
		frequency: { value: 0 },
		connect: vi.fn(),
		start: vi.fn((when = 0) => {
			calls.push(`start ${String(when)}`);
		}),
		stop: vi.fn((when = 0) => {
			calls.push(`stop ${String(when)}`);
		}),
		ended: [] as (() => void)[],
		addEventListener: vi.fn((type: string, listener: () => void) => {
			if (type === 'ended') oscillator.ended.push(listener);
		})
	};
	const gain = { gain: { value: 1 }, connect: vi.fn() };
	const close = vi.fn(async () => {});
	class Context {
		currentTime = 2;
		destination = 'speakers';
		createOscillator = () => oscillator;
		createGain = () => gain;
		close = close;
	}
	return { Context, oscillator, gain, close, calls };
}

describe('beep', () => {
	it('plays a short tone and closes the audio context after', () => {
		const { Context, oscillator, gain, close, calls } = audio();
		expect(beep({ AudioContext: Context })).toBe(true);
		expect(oscillator.frequency.value).toBe(880);
		expect(gain.gain.value).toBeCloseTo(0.2);
		expect(oscillator.connect).toHaveBeenCalledWith(gain);
		expect(gain.connect).toHaveBeenCalledWith('speakers');
		expect(calls).toEqual(['start 2', 'stop 2.6']);
		expect(close).not.toHaveBeenCalled();
		for (const listener of oscillator.ended) listener();
		expect(close).toHaveBeenCalled();
	});

	it('does nothing without Web Audio, or when it fails', () => {
		expect(beep({})).toBe(false);
		const Broken = function () {
			throw new Error('no audio device');
		} as unknown as NonNullable<AlarmEnvironment['AudioContext']>;
		expect(beep({ AudioContext: Broken })).toBe(false);
	});
});

describe('vibrate', () => {
	it('vibrates where it can', () => {
		const canBuzz = vi.fn(() => true);
		expect(vibrate({ vibrate: canBuzz })).toBe(true);
		expect(canBuzz).toHaveBeenCalledWith([300, 150, 300]);
		expect(vibrate({ vibrate: () => false })).toBe(false);
		expect(vibrate({})).toBe(false);
		expect(
			vibrate({
				vibrate: () => {
					throw new Error('blocked');
				}
			})
		).toBe(false);
	});
});

describe('ringAlarm', () => {
	it('uses every alarm the browser has', () => {
		const { Api, shown } = notificationApi('granted');
		const { Context } = audio();
		expect(ringAlarm({ Notification: Api, AudioContext: Context, vibrate: () => true }, 'Rice is done', 'Curry')).toEqual({
			notified: true,
			beeped: true,
			vibrated: true
		});
		expect(shown).toHaveLength(1);
		expect(ringAlarm({}, 'Rice is done', 'Curry')).toEqual({ notified: false, beeped: false, vibrated: false });
	});
});

describe('browserAlarmEnvironment', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('reads the browser’s APIs', () => {
		const { Api } = notificationApi('granted');
		const { Context } = audio();
		const canBuzz = vi.fn(() => true);
		vi.stubGlobal('Notification', Api);
		vi.stubGlobal('AudioContext', Context);
		vi.stubGlobal('navigator', { vibrate: canBuzz });
		const env = browserAlarmEnvironment();
		expect(env.Notification).toBe(Api);
		expect(env.AudioContext).toBe(Context);
		expect(env.vibrate?.([1])).toBe(true);
		expect(canBuzz).toHaveBeenCalledWith([1]);
	});

	it('falls back to the prefixed audio context and leaves out what is missing', () => {
		const { Context } = audio();
		vi.stubGlobal('Notification', undefined);
		vi.stubGlobal('AudioContext', undefined);
		vi.stubGlobal('webkitAudioContext', Context);
		vi.stubGlobal('navigator', {});
		expect(browserAlarmEnvironment()).toStrictEqual({ AudioContext: Context });
	});

	it('leaves out every API the browser lacks', () => {
		vi.stubGlobal('Notification', undefined);
		vi.stubGlobal('AudioContext', undefined);
		vi.stubGlobal('webkitAudioContext', undefined);
		vi.stubGlobal('navigator', {});
		expect(browserAlarmEnvironment()).toStrictEqual({});
	});

	it('works without a navigator', () => {
		vi.stubGlobal('navigator', undefined);
		expect(browserAlarmEnvironment().vibrate).toBeUndefined();
	});
});

function wakeLock(fail = 0) {
	const sentinels: { released: boolean; release: ReturnType<typeof vi.fn> }[] = [];
	let failures = fail;
	const request = vi.fn(async () => {
		if (failures > 0) {
			failures--;
			throw new Error('NotAllowedError');
		}
		const sentinel = {
			released: false,
			release: vi.fn(async () => {
				sentinel.released = true;
			})
		};
		sentinels.push(sentinel);
		return sentinel;
	});
	const listeners = new Set<() => void>();
	const document = {
		visibilityState: 'visible' as DocumentVisibilityState,
		addEventListener: vi.fn((type: string, function_: () => void) => type === 'visibilitychange' && listeners.add(function_)),
		removeEventListener: vi.fn((type: string, function_: () => void) => type === 'visibilitychange' && listeners.delete(function_))
	};
	const env = { wakeLock: { request }, document } as unknown as WakeLockEnvironment;
	const fire = () => {
		listeners.forEach((function_) => {
			function_();
		});
	};
	return { env, request, sentinels, document, listeners, fire };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('keepScreenOn', () => {
	it('does nothing where the browser has no wake lock', () => {
		const release = keepScreenOn({});
		expect(() => {
			release();
		}).not.toThrow();
	});

	it('does not watch the page where the browser has no wake lock', () => {
		const { document } = wakeLock();
		const release = keepScreenOn({ document });
		release();
		expect(document.addEventListener).not.toHaveBeenCalled();
	});

	it('holds the lock and releases it on leave', async () => {
		const { env, request, sentinels, document, listeners } = wakeLock();
		const release = keepScreenOn(env);
		await flush();
		expect(request).toHaveBeenCalledWith('screen');
		expect(document.addEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
		release();
		expect(sentinels.at(0)!.release).toHaveBeenCalled();
		expect(listeners.size).toBe(0);
		release();
		expect(sentinels.at(0)!.release).toHaveBeenCalledTimes(1);
	});

	it('takes the lock again when the page comes back', async () => {
		const { env, request, sentinels, document, fire } = wakeLock();
		const release = keepScreenOn(env);
		await flush();
		fire();
		await flush();
		expect(request).toHaveBeenCalledTimes(1);

		sentinels.at(0)!.released = true;
		document.visibilityState = 'hidden';
		fire();
		await flush();
		expect(request).toHaveBeenCalledTimes(1);

		document.visibilityState = 'visible';
		fire();
		await flush();
		expect(request).toHaveBeenCalledTimes(2);
		release();
		expect(sentinels.at(1)!.release).toHaveBeenCalled();
	});

	it('retries after a refusal', async () => {
		const { env, request, fire } = wakeLock(1);
		const release = keepScreenOn(env);
		await flush();
		expect(request).toHaveBeenCalledTimes(1);
		fire();
		await flush();
		expect(request).toHaveBeenCalledTimes(2);
		release();
	});

	it('lets go of a lock granted after leaving', async () => {
		const { env, sentinels } = wakeLock();
		const release = keepScreenOn(env);
		release();
		await flush();
		expect(sentinels.at(0)!.release).toHaveBeenCalled();
	});

	it('works without a document to watch', async () => {
		const { request } = wakeLock();
		const release = keepScreenOn({ wakeLock: { request } });
		await flush();
		expect(request).toHaveBeenCalled();
		release();
	});
});
