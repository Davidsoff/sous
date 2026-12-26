import { getContext, setContext } from 'svelte';
import type { CurrentWeeks } from './plan';

export const LOADED_WEEKS = Symbol('loaded weeks');

// The weeks that the week rail loads after the page data.
export class LoadedWeeks {
	// Raw, because latest() compares the page data by identity.
	#loaded = $state.raw<{ replaces: CurrentWeeks; weeks: CurrentWeeks } | null>(null);

	// New page data is a new object, so it wins.
	latest(pageWeeks: CurrentWeeks): CurrentWeeks {
		return this.#loaded?.replaces === pageWeeks ? this.#loaded.weeks : pageWeeks;
	}

	replace(pageWeeks: CurrentWeeks, weeks: CurrentWeeks): void {
		this.#loaded = { replaces: pageWeeks, weeks };
	}
}

export function provideLoadedWeeks(): LoadedWeeks {
	return setContext(LOADED_WEEKS, new LoadedWeeks());
}

// A component test renders without the app shell, which provides the weeks.
export function loadedWeeks(): LoadedWeeks {
	return getContext<LoadedWeeks | undefined>(LOADED_WEEKS) ?? new LoadedWeeks();
}
