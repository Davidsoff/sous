// Preload for the server under test (node --import): answers each HTTPS request with a small product file, so that the browser
// scripts never use the network. The names have the English ingredients of the seed.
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
