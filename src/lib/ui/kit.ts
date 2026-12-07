import { goto, invalidate, refreshAll } from '$app/navigation';

export type NavigateOptions = NonNullable<Parameters<typeof goto>[1]>;

// Components navigate through here so tests can vi.mock('#lib/ui/kit.ts').
export function navigate(url: string | URL, options?: NavigateOptions): Promise<void> {
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass app paths that they built; this wrapper exists so tests can mock it
	return goto(url, options);
}

export function refresh(): Promise<void> {
	return refreshAll();
}

// Reruns only the root layout load, which depends on 'sous:sync'. The page keeps its data.
export function refreshSync(): Promise<void> {
	return invalidate('sous:sync');
}
