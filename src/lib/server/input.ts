import { parseQuantity } from '../cooklang/quantity';
import type { Quantity } from '../cooklang/types';

export class InputError extends Error {
	readonly status = 400;
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'InputError';
	}
}

export type Body = Record<string, unknown>;

const EMPTY = new Set<unknown>([undefined, null, '']);

// A JSON body is a plain object, so a key like "constructor" would also find a member of Object.prototype.
function field(body: Body, key: string): unknown {
	return Object.hasOwn(body, key) ? body[key] : undefined;
}

export function asObject(value: unknown, what = 'The request'): Body {
	if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new InputError(`${what} must be a JSON object`);
	return value as Body;
}

export async function readJson(request: Request): Promise<Body> {
	let value: unknown;
	try {
		value = await request.json();
	} catch {
		throw new InputError('The request body is not valid JSON');
	}
	return asObject(value);
}

export function text(body: Body, key: string, options: { max?: number; allowEmpty?: boolean } = {}): string {
	const value = field(body, key);
	if (typeof value !== 'string') throw new InputError(`"${key}" must be text`);
	if (!options.allowEmpty && !value.trim()) throw new InputError(`"${key}" is empty`);
	const max = options.max ?? 1_000_000;
	if (value.length > max) throw new InputError(`"${key}" is longer than ${String(max)} characters`);
	return value;
}

export function optionalText(body: Body, key: string, options: { max?: number } = {}): string | null {
	const value = field(body, key);
	return EMPTY.has(value) ? null : text(body, key, { ...options, allowEmpty: true });
}

export function integer(body: Body, key: string, min = 0): number {
	const value = field(body, key);
	if (!Number.isSafeInteger(value) || (value as number) < min)
		throw new InputError(`"${key}" must be a whole number of at least ${String(min)}`);
	return value as number;
}

export function hasFlag(body: Body, key: string): boolean {
	const value = field(body, key);
	if (value === undefined) return false;
	if (typeof value !== 'boolean') throw new InputError(`"${key}" must be true or false`);
	return value;
}

// The old name, until src/routes/api/import/+server.ts uses hasFlag.

export function textList(body: Body, key: string, maxItems = 500): string[] {
	const value = field(body, key);
	if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) throw new InputError(`"${key}" must be a list of text`);
	if (value.length > maxItems) throw new InputError(`"${key}" has more than ${String(maxItems)} items`);
	return value as string[];
}

export function quantity(body: Body, key: string): Quantity | null {
	const value = field(body, key);
	if (value === undefined || value === null) return null;
	if (Number.isFinite(value) && (value as number) > 0)
		return { value: { kind: 'number', value: value as number }, unit: null, scalable: true };
	if (typeof value === 'string' && value.length <= 100 && !/[\n\{\}]/v.test(value)) return parseQuantity(value);
	throw new InputError(`"${key}" must be an amount like 2 or 2%kg`);
}

export function oneOf<T extends string>(body: Body, key: string, options: readonly T[]): T {
	const value = field(body, key);
	if (!(options as readonly unknown[]).includes(value)) {
		throw new InputError(`"${key}" must be one of: ${options.join(', ')}`);
	}
	return value as T;
}
