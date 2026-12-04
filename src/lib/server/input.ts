import { parseQuantity } from '../cooklang/quantity';
import type { Quantity } from '../cooklang/types';

/** A request that is missing something or has the wrong type. */
export class InputError extends Error {
	readonly status = 400;
	constructor(message: string) {
		super(message);
		this.name = 'InputError';
	}
}

export type Body = Record<string, unknown>;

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
	const value = body[key];
	if (typeof value !== 'string') throw new InputError(`"${key}" must be text`);
	if (!options.allowEmpty && !value.trim()) throw new InputError(`"${key}" is empty`);
	const max = options.max ?? 1_000_000;
	if (value.length > max) throw new InputError(`"${key}" is longer than ${max} characters`);
	return value;
}

export function optionalText(body: Body, key: string, options: { max?: number } = {}): string | null {
	const value = body[key];
	if (value === undefined || value === null || value === '') return null;
	return text(body, key, { ...options, allowEmpty: true });
}

export function integer(body: Body, key: string, min = 0): number {
	const value = body[key];
	if (typeof value !== 'number' || !Number.isInteger(value) || value < min) throw new InputError(`"${key}" must be a whole number of at least ${min}`);
	return value;
}

export function flag(body: Body, key: string): boolean {
	const value = body[key];
	if (value === undefined) return false;
	if (typeof value !== 'boolean') throw new InputError(`"${key}" must be true or false`);
	return value;
}

export function textList(body: Body, key: string, maxItems = 500): string[] {
	const value = body[key];
	if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) throw new InputError(`"${key}" must be a list of text`);
	if (value.length > maxItems) throw new InputError(`"${key}" has more than ${maxItems} items`);
	return value as string[];
}

/** A quantity written the Cooklang way, like `2%kg`, or a plain number. */
export function quantity(body: Body, key: string): Quantity | null {
	const value = body[key];
	if (value === undefined || value === null) return null;
	if (typeof value === 'number' && Number.isFinite(value) && value > 0) return { value: { kind: 'number', value }, unit: null, scalable: true };
	if (typeof value === 'string' && value.length <= 100 && !/[{}\n]/.test(value)) return parseQuantity(value);
	throw new InputError(`"${key}" must be an amount like 2 or 2%kg`);
}

export function oneOf<T extends string>(body: Body, key: string, options: readonly T[]): T {
	const value = body[key];
	if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) {
		throw new InputError(`"${key}" must be one of: ${options.join(', ')}`);
	}
	return value as T;
}
