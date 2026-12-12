import { networkErrorMessage } from './offline';

export class ApiError extends Error {
	// eslint-disable-next-line unicorn/custom-error-definition -- every caller passes the HTTP status as the second argument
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

// A missing navigator (outside a browser) counts as online.
function isOnline(): boolean {
	const { navigator } = globalThis as { navigator?: { onLine?: boolean } };
	return navigator?.onLine !== false;
}

async function readJson(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		// Not JSON; the caller keeps its generic message.
		return null;
	}
}

async function failureMessage(response: Response): Promise<string> {
	const data = (await readJson(response)) as { message?: unknown } | null;
	const message = data?.message;
	return typeof message === 'string' && message ? message : `Request failed (${String(response.status)})`;
}

export async function api<T>(url: string, options: RequestOptions = {}): Promise<T> {
	const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
	let body = options.body;
	if (options.json !== undefined) {
		headers['content-type'] = 'application/json';
		body = JSON.stringify(options.json);
	}
	const init: RequestInit = { method: options.method ?? (body === undefined ? 'GET' : 'POST'), headers };
	if (body !== undefined) init.body = body;
	const send = options.fetch ?? fetch;
	let response: Response;
	try {
		response = await send(url, init);
	} catch (error) {
		// fetch rejects with a TypeError when the network (or the sign-in redirect) fails.
		if (error instanceof TypeError) throw new ApiError(networkErrorMessage(isOnline()), 0);
		throw error;
	}
	if (!response.ok) throw new ApiError(await failureMessage(response), response.status);
	return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function recipeUrl(path: string, prefix = '/recipes'): string {
	return `${prefix}/${path
		.split('/')
		.map((part) => encodeURIComponent(part))
		.join('/')}`;
}
