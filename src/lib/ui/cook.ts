import type { ParsedRecipe, Step } from '../cooklang/types';
import { recipeUrl } from './api';
import { withServings } from './links';
import { ingredientKey } from './recipe-view';

function ignore(): void {
	// Nothing to do: the caller does not need the result.
}

export function exitUrl(path: string, servings: number | null): string {
	return withServings(recipeUrl(path), servings);
}

export function clampStep(index: number, count: number): number {
	return count <= 0 ? 0 : Math.min(count - 1, Math.max(0, index));
}

export type StepKey = 'previous' | 'next' | null;

export interface KeyLike {
	key: string;
	altKey?: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
	shiftKey?: boolean;
	defaultPrevented?: boolean;
	target?: EventTarget | null;
}

function isEditable(target: EventTarget | null | undefined): boolean {
	const element = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
	const tag = element?.tagName ?? '';
	return tag !== '' && (element?.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag));
}

export function stepKey(event: KeyLike): StepKey {
	if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || isEditable(event.target)) return null;
	if (event.key === 'ArrowLeft') return 'previous';
	if (event.key === 'ArrowRight') return 'next';
	return null;
}

export function stepIngredientKeys(recipe: ParsedRecipe, step: Step): Set<string> {
	const keys = new Set<string>();
	for (const item of step.items) {
		const ingredient = item.type === 'ingredient' ? recipe.ingredients.at(item.index) : undefined;
		if (ingredient) keys.add(ingredientKey(ingredient));
	}
	return keys;
}

export function timerName(name: string | null, label: string, step: number): string {
	const trimmed = name?.trim();
	const stepText = String(step);
	return trimmed ? `${trimmed} (step ${stepText})` : `${label} (step ${stepText})`;
}

export type Permission = 'default' | 'granted' | 'denied';

export interface NotificationApi {
	permission: Permission;
	requestPermission(): Promise<Permission>;
	new (title: string, options?: { body?: string; tag?: string }): unknown;
}

export interface AlarmEnvironment {
	Notification?: NotificationApi;
	AudioContext?: new () => AudioContextLike;
	vibrate?: (pattern: number[]) => boolean;
}

interface AudioContextLike {
	currentTime: number;
	destination: unknown;
	createOscillator(): {
		frequency: { value: number };
		connect(target: unknown): unknown;
		start(when?: number): void;
		stop(when?: number): void;
		addEventListener(type: 'ended', listener: () => void): void;
	};
	createGain(): { gain: { value: number }; connect(target: unknown): unknown };
	close(): Promise<void>;
}

export function browserAlarmEnvironment(): AlarmEnvironment {
	const scope = globalThis as unknown as {
		Notification?: NotificationApi;
		AudioContext?: new () => AudioContextLike;
		webkitAudioContext?: new () => AudioContextLike;
		navigator?: { vibrate?: (pattern: number[]) => boolean };
	};
	const nav = scope.navigator;
	const AudioContextClass = scope.AudioContext ?? scope.webkitAudioContext;
	const env: AlarmEnvironment = {};
	if (scope.Notification) env.Notification = scope.Notification;
	if (AudioContextClass) env.AudioContext = AudioContextClass;
	if (typeof nav?.vibrate === 'function') env.vibrate = nav.vibrate.bind(nav);
	return env;
}

// Asking is only allowed after a user gesture, and the answer may be a refusal; neither stops the timer.
export async function askNotificationPermission(env: AlarmEnvironment): Promise<Permission | 'unsupported'> {
	const api = env.Notification;
	if (!api) return 'unsupported';
	if (api.permission !== 'default') return api.permission;
	try {
		return await api.requestPermission();
	} catch {
		return 'denied';
	}
}

export interface AlarmResult {
	notified: boolean;
	beeped: boolean;
	vibrated: boolean;
}

export function didNotify(env: AlarmEnvironment, title: string, body: string): boolean {
	const api = env.Notification;
	if (api?.permission !== 'granted') return false;
	try {
		new api(title, { body, tag: `sous-timer-${title}` });
		return true;
	} catch {
		return false;
	}
}

export function didBeep(env: AlarmEnvironment): boolean {
	const AudioContextClass = env.AudioContext;
	if (!AudioContextClass) return false;
	try {
		const context = new AudioContextClass();
		const oscillator = context.createOscillator();
		const gain = context.createGain();
		oscillator.frequency.value = 880;
		gain.gain.value = 0.2;
		oscillator.connect(gain);
		gain.connect(context.destination);
		oscillator.addEventListener('ended', () => void context.close().catch(ignore));
		oscillator.start(context.currentTime);
		oscillator.stop(context.currentTime + 0.6);
		return true;
	} catch {
		return false;
	}
}

export function didVibrate(env: AlarmEnvironment): boolean {
	const run = env.vibrate;
	if (!run) return false;
	try {
		return run([300, 150, 300]);
	} catch {
		return false;
	}
}

export function ringAlarm(env: AlarmEnvironment, title: string, body: string): AlarmResult {
	return { notified: didNotify(env, title, body), beeped: didBeep(env), vibrated: didVibrate(env) };
}

interface WakeLockSentinelLike {
	released: boolean;
	release(): Promise<void>;
}

export interface WakeLockEnvironment {
	wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } | undefined;
	document?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
}

export function keepScreenOn(env: WakeLockEnvironment): () => void {
	const { wakeLock, document } = env;
	if (!wakeLock) return ignore;
	let sentinel: WakeLockSentinelLike | null = null;
	let isActive = true;

	// A lock granted after leave is let go at once.
	const hold = async (next: WakeLockSentinelLike) => {
		if (isActive) sentinel = next;
		else await next.release();
	};
	const acquire = async () => {
		if (!isActive || (sentinel && !sentinel.released)) return;
		try {
			await hold(await wakeLock.request('screen'));
		} catch {
			// The browser refuses while the page is hidden or on low battery; the next visibility change retries.
		}
	};
	const onVisibility = () => {
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- acquire() catches a refused lock; the next visibility change tries again
		if (document?.visibilityState === 'visible') void acquire();
	};

	// eslint-disable-next-line @typescript-eslint/no-floating-promises -- acquire() catches a refused lock; the next visibility change tries again
	void acquire();
	document?.addEventListener('visibilitychange', onVisibility);
	return () => {
		isActive = false;
		document?.removeEventListener('visibilitychange', onVisibility);
		if (sentinel && !sentinel.released) void sentinel.release().catch(ignore);
		sentinel = null;
	};
}

export { browserAlarmEnvironment as browserAlarmEnv };
export type { WakeLockEnvironment as WakeLockEnv };
