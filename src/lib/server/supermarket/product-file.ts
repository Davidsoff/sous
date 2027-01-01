import type { Product } from '../../cooklang/supermarket';
import { errorMessage } from '../errors';
import type { FetchedPage } from '../import/safe-fetch';

// Checkjebon publishes this file each day (MIT licence). It has the products of each Dutch supermarket.
const ADDRESS = 'https://raw.githubusercontent.com/supermarkt/checkjebon/main/data/supermarkets.json';
// The file was 10 MB in 2026.
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
// After a failed download, a review does not wait for the next try each time.
const RETRY_MS = 5 * 60 * 1000;

type FetchPage = (url: string, accept: string, maxBytes: number) => Promise<Pick<FetchedPage, 'body'>>;
type Products = ReadonlyMap<string, Product>;

// `problem` says why there are no products.
type ProductFileCopy = { products: Products; problem: null } | { products: null; problem: string };

// Gives the products of Albert Heijn by id. Downloads the file only when the copy in memory is too old.
export type ProductFile = () => Promise<ProductFileCopy>;

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function productFrom(entry: unknown): Product | null {
	const { n: name, l: link, p: price, s: packSize } = isObject(entry) ? entry : {};
	if (typeof name !== 'string' || typeof link !== 'string') return null;
	const id = /^wi(?<id>\d+)/v.exec(link)?.groups?.['id'];
	if (id === undefined) return null;
	const product: Product = { id, name, packSize: typeof packSize === 'string' && packSize !== '' ? packSize : null };
	return typeof price === 'number' ? { ...product, price } : product;
}

function parseProducts(text: string): Products {
	const supermarkets: unknown = JSON.parse(text);
	const section: unknown = Array.isArray(supermarkets) ? supermarkets.find((each) => isObject(each) && each['n'] === 'ah') : null;
	const entries: unknown = isObject(section) ? section['d'] : null;
	const products = Array.isArray(entries) ? entries.map((entry) => productFrom(entry)).filter((product) => product !== null) : [];
	if (products.length === 0) throw new Error('the product file has no products of Albert Heijn');
	return new Map(products.map((product) => [product.id, product]));
}

export function createProductFile(fetchPage: FetchPage): ProductFile {
	let copy: ProductFileCopy = { products: null, problem: '' };
	let nextDownload = 0;
	let running: Promise<void> | null = null;

	async function download(): Promise<void> {
		try {
			const { body } = await fetchPage(ADDRESS, 'application/json', MAX_BYTES);
			copy = { products: parseProducts(body.toString('utf8')), problem: null };
			nextDownload = Date.now() + MAX_AGE_MS;
		} catch (error) {
			const problem = `Sous could not get the products of Albert Heijn: ${errorMessage(error)}`;
			// An old copy is better than no products.
			if (copy.products) console.warn(`${problem}. Sous uses the old copy.`);
			else copy = { products: null, problem };
			nextDownload = Date.now() + RETRY_MS;
		} finally {
			running = null;
		}
	}

	return async () => {
		if (Date.now() >= nextDownload) {
			// Two reviews at the same time share one download.
			running ??= download();
			await running;
		}
		return copy;
	};
}
