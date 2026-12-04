export interface ErrorCopy {
	title: string;
	text: string;
}

// SvelteKit's own messages for these statuses say nothing a cook can use.
const GENERIC = new Set(['Not Found', 'Internal Error']);

export function errorCopy(status: number, message: string | undefined): ErrorCopy {
	const specific = message && !GENERIC.has(message) ? message : null;
	if (status === 404) {
		return { title: 'Page not found', text: specific ?? 'The link may be out of date, or the recipe was renamed or deleted.' };
	}
	return { title: 'Something went wrong', text: specific ?? 'Sous ran into a problem. Try again in a moment.' };
}
