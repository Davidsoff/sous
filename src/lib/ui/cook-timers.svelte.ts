import { getContext, setContext } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import { addTime, isDone, pause, progress, remaining, resume, startTimer, type CookTimer } from './timers';

export interface CookTimerView extends CookTimer {
	running: boolean;
	done: boolean;
	remaining: number;
	progress: number;
}

export interface CookTimersOptions {
	now?: () => number;
	onFinish?: (timer: CookTimer) => void;
	tickMs?: number;
}

function ignoreFinish(): void {
	// No callback: a finished timer only shows as done.
}

export class CookTimers {
	#list = $state<CookTimer[]>([]);
	#now = $state(0);
	#rang = new SvelteSet<number>();
	#nextId = 1;
	#interval: ReturnType<typeof setInterval> | null = null;
	#clock: () => number;
	#onFinish: (timer: CookTimer) => void;
	#tickMs: number;

	constructor(options: CookTimersOptions = {}) {
		this.#clock = options.now ?? (() => Date.now());
		this.#onFinish = options.onFinish ?? ignoreFinish;
		this.#tickMs = options.tickMs ?? 250;
		this.#now = this.#clock();
	}

	#update(id: number, change: (timer: CookTimer, now: number) => CookTimer) {
		this.#now = this.#clock();
		this.#list = this.#list.map((timer) => (timer.id === id ? change(timer, this.#now) : timer));
	}

	#schedule() {
		if (this.#interval === null)
			this.#interval = setInterval(() => {
				this.tick();
			}, this.#tickMs);
	}

	#stop() {
		if (this.#interval !== null) clearInterval(this.#interval);
		this.#interval = null;
	}

	get timers(): CookTimerView[] {
		const now = this.#now;
		return this.#list.map((timer) => {
			return {
				...timer,
				running: timer.endsAt !== null && !isDone(timer, now),
				done: isDone(timer, now),
				remaining: remaining(timer, now),
				progress: progress(timer, now)
			};
		});
	}

	start(label: string, seconds: number): number {
		const id = this.#nextId++;
		this.#now = this.#clock();
		this.#list.push(startTimer(id, label, seconds, this.#now));
		this.#schedule();
		return id;
	}

	pause(id: number) {
		this.#update(id, pause);
	}

	resume(id: number) {
		this.#update(id, resume);
	}

	addMinute(id: number) {
		this.#rang.delete(id);
		this.#update(id, (timer, now) => addTime(timer, 60, now));
		this.#schedule();
	}

	dismiss(id: number) {
		this.#list = this.#list.filter((timer) => timer.id !== id);
		this.#rang.delete(id);
		if (this.#list.length === 0) this.#stop();
	}

	tick() {
		this.#now = this.#clock();
		for (const timer of this.#list) {
			if (this.#rang.has(timer.id) || !isDone(timer, this.#now)) continue;
			this.#rang.add(timer.id);
			this.#onFinish(timer);
		}
	}

	destroy() {
		this.#stop();
	}
}

export const COOK_TIMERS = Symbol('cook timers');

export function setCookTimers(timers: CookTimers): CookTimers {
	return setContext(COOK_TIMERS, timers);
}

export function getCookTimers(): CookTimers {
	const timers = getContext<CookTimers | undefined>(COOK_TIMERS);
	if (!timers) throw new Error('getCookTimers needs setCookTimers in a parent component');
	return timers;
}
