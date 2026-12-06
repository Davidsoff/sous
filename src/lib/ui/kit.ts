import { goto, invalidate, invalidateAll } from '$app/navigation';

export type NavigateOptions = NonNullable<Parameters<typeof goto>[1]>;

// Components navigate through here so tests can vi.mock('#lib/ui/kit.ts').
export function navigate(url: string | URL, options?: NavigateOptions): Promise<void> {
	return goto(url, options);
}

export function refresh(): Promise<void> {
	return invalidateAll();
}

// Reruns only the root layout load, which depends on 'sous:sync'. The page keeps its data.
export function refreshSync(): Promise<void> {
	return invalidate('sous:sync');
}
