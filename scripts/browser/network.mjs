// Preload for the server under test (node --import), so that the browser scripts never use the network. It answers each HTTPS
// request with a small product file, and each fetch() as a Picnic that accepts all accounts. The names have the English ingredients of the seed.
import { once } from 'node:events';
import https from 'node:https';
import { createServer, request } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';

/**
@type {[number, string, number, string][]}
*/
const products = [
	[1001, 'AH bananen', 1.79, '1 kg'],
	[1002, 'AH kruimige aardappelen met een lange naam voor de controle van de regels', 3.49, '3 kg'],
	[2001, 'AH Garlic', 1.29, '2 stuks'],
	[2002, 'AH Biologisch Garlic', 1.39, '100 g'],
	[2003, 'AH Garlic gemalen', 0.75, '70 g'],
	[2004, 'Drogheria Garlic met een heel lange productnaam voor de controle van de regels op een telefoon', 13.79, '3 x 53 g'],
	[2006, 'AH Butter', 2.39, '250 g'],
	[2007, 'AH Lemons', 1.99, '4 stuks']
];
const entries = products.map(([id, name, price, size]) => ({ n: name, l: `wi${String(id)}/product`, p: price, s: size }));
const file = JSON.stringify([{ n: 'ah', d: entries }]);

const server = createServer((_request, response) => {
	response.end(file);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
server.unref();
const address = server.address();
const port = typeof address === 'object' ? address?.port : undefined;

https.request = /** @type {typeof https.request} */ (
	(/** @type {unknown} */ _url, /** @type {unknown} */ _options, /** @type {any} */ onResponse) =>
		request(`http://127.0.0.1:${String(port)}`, onResponse)
);
syncBuiltinESMExports();

/**
@param {string[]} rows
*/
function pageAnswer(...rows) {
	return new Response(rows.join('\n'), { headers: { 'content-type': 'text/x-component', 'x-page-version': '1' } });
}

const tiles = products.map(([id, name, price, size]) => {
	return {
		type: 'sellable',
		id: `s${String(id)}`,
		title: { title: name.replace('AH ', 'Picnic ') },
		price: { priceValue: price },
		suffixes: [{ type: 'TEXT', text: size }]
	};
});
const storeResults = { SUPERMARKET: { sections: [{ items: tiles }] } };

// The paths and the bodies are those of picnic-client.test.ts.
/**
@param {string} hostname
@param {string} pathname
*/
function picnicAnswer(hostname, pathname) {
	if (hostname === 'cdn.test') return new Response('act_fetchSearchResults_ab12');
	if (!hostname.endsWith('.picnicinternational.com')) throw new TypeError(`The browser scripts do not use the network: ${hostname}`);
	if (pathname.endsWith('/user/login')) {
		const body = { user_id: 'u', second_factor_authentication_required: false, show_second_factor_authentication_intro: false };
		return Response.json(body, { headers: { 'x-picnic-auth': 'KEY' } });
	}
	if (pathname.endsWith('/user/logout')) return new Response(null);
	if (pathname.endsWith('/bootstrap'))
		return Response.json({ in_app_feature_config: { client_component_cdn_base_url: 'https://cdn.test' } });
	if (pathname.includes('/pages/search-page-results')) {
		return pageAnswer(
			'1:I["./search-page-params/search-page-params-provider.tsx",["params.1"],"Provider"]',
			'2:I["./search-page-content/results/index.tsx",["results.1"],"Results"]',
			'0:["$","$L1",null,{"params":{"dayOffset":0,"searchId":"id"}}]'
		);
	}
	return pageAnswer(`0:${JSON.stringify(['$', 'results', null, { storeResults }])}`);
}

// eslint-disable-next-line unicorn/no-global-object-property-assignment -- picnic-api has no other place for a stub: it reads the global fetch.
globalThis.fetch = (input) => {
	const { hostname, pathname } = new URL(input instanceof Request ? input.url : input);
	return Promise.resolve(picnicAnswer(hostname, pathname));
};
