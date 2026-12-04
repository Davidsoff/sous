export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
		this.name = 'ApiError';
	}
}

export interface RequestOptions {
	method?: string;
	json?: unknown;
	body?: BodyInit;
	headers?: Record<string, string>;
	fetch?: typeof fetch;
}

/** Calls the app's JSON API and turns error responses into an `ApiError` with the server's message. */
export async function api<T>(url: string, options: RequestOptions = {}): Promise<T> {
	const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
	let body = options.body;
	if (options.json !== undefined) {
		headers['content-type'] = 'application/json';
		body = JSON.stringify(options.json);
	}
	const response = await (options.fetch ?? fetch)(url, { method: options.method ?? (body === undefined ? 'GET' : 'POST'), headers, body });
	if (!response.ok) {
		let message = `Request failed (${response.status})`;
		try {
			const data = (await response.json()) as { message?: unknown };
			if (typeof data.message === 'string' && data.message) message = data.message;
		} catch {
			// Not JSON; keep the generic message.
		}
		throw new ApiError(message, response.status);
	}
	if (response.status === 204) return undefined as T;
	return (await response.json()) as T;
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function recipeUrl(path: string, prefix = '/recipes'): string {
	return `${prefix}/${path.split('/').map(encodeURIComponent).join('/')}`;
}
