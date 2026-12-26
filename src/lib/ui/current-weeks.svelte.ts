import type { CurrentWeeks } from './plan';

class LoadedWeeks {
	// Raw, because latestWeeks() compares the page data by identity.
	current = $state.raw<{ replaces: CurrentWeeks; weeks: CurrentWeeks } | null>(null);
}

const loaded = new LoadedWeeks();

// The weeks that the week rail loaded after the page data. New page data has a new object, so it wins.
export function latestWeeks(pageWeeks: CurrentWeeks): CurrentWeeks {
	return loaded.current?.replaces === pageWeeks ? loaded.current.weeks : pageWeeks;
}

export function replaceWeeks(pageWeeks: CurrentWeeks, weeks: CurrentWeeks): void {
	loaded.current = { replaces: pageWeeks, weeks };
}
