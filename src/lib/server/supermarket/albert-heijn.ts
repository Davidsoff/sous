import { groupsOf } from '../../cooklang/defined';
import type { BasketLink, Product } from '../../cooklang/supermarket';
import type { CatalogResult, ProductCatalog, ProductToFill, ProductSources, SupermarketAdapter } from './adapter';

const HOSTS = new Set(['ah.nl', 'www.ah.nl']);
// Clients report that Albert Heijn drops the products after the 25th without a message.
const MAX_PRODUCTS = 25;

// Null for a wrong percent code.
function decoded(slug: string): string | null {
	try {
		return decodeURIComponent(slug);
	} catch {
		return null;
	}
}

// "ah-halfvolle-melk" gives "AH halfvolle melk".
function productName(slug: string): string {
	const words = slug.replaceAll(/[\s\p{Cc}\-]+/gv, ' ').trim();
	return words.replace(/^(?:ah(?= )|.)/v, (start) => start.toUpperCase());
}

function productAt(address: string): Product | null {
	const text = address.trim();
	const url = URL.parse(/^https?:/iv.test(text) ? text : `https://${text}`);
	if (!url || !HOSTS.has(url.hostname)) return null;
	const { id, slug = '' } = groupsOf(/^\/producten\/product\/wi(?<id>\d+)(?:\/(?<slug>[^\/]*))?\/?$/v.exec(url.pathname));
	const name = decoded(slug);
	return id === undefined || name === null ? null : { id, name: productName(name) || `Product ${id}`, packSize: null };
}

function linksFor(packs: ProductToFill[]): BasketLink[] {
	const links: BasketLink[] = [];
	for (let start = 0; start < packs.length; start += MAX_PRODUCTS) {
		const part = packs.slice(start, start + MAX_PRODUCTS);
		const products = part.map(({ productId, packCount }) => `p=${encodeURIComponent(productId)}:${String(packCount)}`);
		links.push({
			url: `https://www.ah.nl/mijnlijst/add-multiple?${products.join('&')}`,
			productIds: part.map(({ productId }) => productId)
		});
	}
	return links;
}

async function openCatalog({ productFile }: ProductSources): Promise<CatalogResult> {
	const { products, problem } = await productFile();
	if (!products) return { catalog: null, problem, blockedUntil: null };
	const catalog: ProductCatalog = {
		isComplete: true,
		known: () => products.values(),
		search: () => Promise.resolve(products.values()),
		find: (id) => Promise.resolve(products.get(id))
	};
	return { catalog, problem: null, blockedUntil: null };
}

export const albertHeijn: SupermarketAdapter = {
	name: 'Albert Heijn',
	openCatalog,
	webLinks: { productAt, exampleAddress: 'https://www.ah.nl/producten/product/wi58169', linksFor }
};
