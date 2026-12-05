import type { ParsedRecipe, Step } from '../cooklang/types';
import { recipeUrl } from './api';

export function exitUrl(path: string, servings: number | null): string {
	const url = recipeUrl(path);
	return servings ? `${url}?servings=${servings}` : url;
}

export function clampStep(index: number, count: number): number {
	if (count <= 0) return 0;
	return Math.min(count - 1, Math.max(0, index));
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
	if (!element?.tagName) return false;
	return element.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName);
}

/** Which way an arrow key moves through the steps, ignoring keys meant for a field or with a modifier. */
export function stepKey(event: KeyLike): StepKey {
	if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
	if (isEditable(event.target)) return null;
	if (event.key === 'ArrowLeft') return 'previous';
	if (event.key === 'ArrowRight') return 'next';
	return null;
}

export function ingredientKey(ingredient: Pick<ParsedRecipe['ingredients'][number], 'name' | 'reference' | 'optional'>): string {
	return `${ingredient.name.toLowerCase()}|${ingredient.reference ?? ''}|${ingredient.optional}`;
}

/** The ingredient list keys (as `ingredientRows` makes them) a step uses. */
export function stepIngredientKeys(recipe: ParsedRecipe, step: Step): Set<string> {
	const keys = new Set<string>();
	for (const item of step.items) {
		if (item.type === 'ingredient') keys.add(ingredientKey(recipe.ingredients[item.index]));
	}
	return keys;
}

export function timerName(name: string | null, label: string, step: number): string {
	const trimmed = name?.trim();
	return trimmed ? `${trimmed} (step ${step})` : `${label} (step ${step})`;
}

export type Permission = 'default' | 'granted' | 'denied';

export interface NotificationApi {
	permission: Permission;
	requestPermission(): Promise<Permission>;
	new (title: string, options?: { body?: string; tag?: string }): unknown;
}

export interface AlarmEnv {
	Notification?: NotificationApi;
	AudioContext?: new () => AudioContextLike;
	vibrate?: (pattern: number[]) => boolean;
}

export interface AudioContextLike {
	currentTime: number;
	destination: unknown;
	createOscillator(): {
		frequency: { value: number };
		connect(target: unknown): unknown;
		start(when?: number): void;
		stop(when?: number): void;
		onended: (() => void) | null;
	};
	createGain(): { gain: { value: number }; connect(target: unknown): unknown };
	close(): Promise<void>;
}

export function browserAlarmEnv(): AlarmEnv {
	const scope = globalThis as unknown as {
		Notification?: NotificationApi;
		AudioContext?: new () => AudioContextLike;
		webkitAudioContext?: new () => AudioContextLike;
		navigator?: { vibrate?: (pattern: number[]) => boolean };
	};
	const nav = scope.navigator;
	return {
		Notification: scope.Notification,
		AudioContext: scope.AudioContext ?? scope.webkitAudioContext,
		vibrate: typeof nav?.vibrate === 'function' ? (pattern) => nav.vibrate!(pattern) : undefined
	};
}

// Asking is only allowed after a user gesture, and the answer may be a refusal; neither stops the timer.
export async function askNotificationPermission(env: AlarmEnv): Promise<Permission | 'unsupported'> {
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

export function notify(env: AlarmEnv, title: string, body: string): boolean {
	const api = env.Notification;
	if (!api || api.permission !== 'granted') return false;
	try {
		new api(title, { body, tag: `sous-timer-${title}` });
		return true;
	} catch {
		return false;
	}
}

export function beep(env: AlarmEnv): boolean {
	if (!env.AudioContext) return false;
	try {
		const context = new env.AudioContext();
		const oscillator = context.createOscillator();
		const gain = context.createGain();
		oscillator.frequency.value = 880;
		gain.gain.value = 0.2;
		oscillator.connect(gain);
		gain.connect(context.destination);
		oscillator.onended = () => void context.close().catch(() => {});
		oscillator.start(context.currentTime);
		oscillator.stop(context.currentTime + 0.6);
		return true;
	} catch {
		return false;
	}
}

export function vibrate(env: AlarmEnv): boolean {
	if (!env.vibrate) return false;
	try {
		return env.vibrate([300, 150, 300]);
	} catch {
		return false;
	}
}

export function ringAlarm(env: AlarmEnv, title: string, body: string): AlarmResult {
	return { notified: notify(env, title, body), beeped: beep(env), vibrated: vibrate(env) };
}

export interface WakeLockSentinelLike {
	released: boolean;
	release(): Promise<void>;
}

export interface WakeLockEnv {
	wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
	document?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
}

/** Keeps the screen on until the returned function is called; a no-op where the browser can't. */
export function keepScreenOn(env: WakeLockEnv): () => void {
	const { wakeLock, document } = env;
	if (!wakeLock) return () => {};
	let sentinel: WakeLockSentinelLike | null = null;
	let active = true;

	const acquire = async () => {
		if (!active || (sentinel && !sentinel.released)) return;
		try {
			const next = await wakeLock.request('screen');
			if (active) sentinel = next;
			else await next.release();
		} catch {
			// The browser refuses while the page is hidden or on low battery; the next visibility change retries.
		}
	};
	const onVisibility = () => {
		if (document?.visibilityState === 'visible') void acquire();
	};

	void acquire();
	document?.addEventListener('visibilitychange', onVisibility);
	return () => {
		active = false;
		document?.removeEventListener('visibilitychange', onVisibility);
		if (sentinel && !sentinel.released) void sentinel.release().catch(() => {});
		sentinel = null;
	};
}
