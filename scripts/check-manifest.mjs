// Validates the web app manifest against tools/schemas/web-manifest.schema.json (SchemaStore, draft-07).
// It also checks that each image the manifest names exists in static/ and, for PNG, has the declared size.
// Usage: node scripts/check-manifest.mjs [manifest path]. Offline. Exits 1 on any finding.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const root = fileURLToPath(new URL('..', import.meta.url));
const staticDir = join(root, 'static');
const manifestPath = process.argv[2] ?? join(staticDir, 'manifest.webmanifest');
const schema = JSON.parse(readFileSync(join(root, 'tools/schemas/web-manifest.schema.json'), 'utf8'));

const findings = [];
const report = (where, message) => findings.push(`${relative(root, manifestPath)} ${where}: ${message}`.replace(' :', ':'));

let manifest;
try {
	manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (error) {
	report('', `cannot read the manifest as JSON: ${error.message}`);
}

if (manifest !== undefined) {
	const ajv = new Ajv({ allErrors: true, strict: true });
	addFormats(ajv);
	const validate = ajv.compile(schema);
	if (!validate(manifest) && validate.errors != null) {
		for (const error of validate.errors) report(error.instancePath || '/', `${error.message} (${error.schemaPath})`);
	}
	for (const { pointer, image } of images(manifest)) checkImage(pointer, image);
}

function images(value) {
	const list = (pointer, entries) =>
		Array.isArray(entries) ? entries.map((image, index) => ({ pointer: `${pointer}/${index}`, image })) : [];
	const shortcuts = Array.isArray(value.shortcuts) ? value.shortcuts : [];
	return [
		...list('/icons', value.icons),
		...list('/screenshots', value.screenshots),
		...shortcuts.flatMap((shortcut, index) => list(`/shortcuts/${index}/icons`, shortcut?.icons))
	];
}

function checkImage(pointer, image) {
	if (typeof image?.src !== 'string') return;
	const url = new URL(image.src, 'https://sous.invalid/manifest.webmanifest');
	if (url.origin !== 'https://sous.invalid')
		return report(pointer, `"${image.src}" is not on the same origin; Sous serves its icons from static/`);
	const file = join(staticDir, decodeURIComponent(url.pathname));
	if (!file.startsWith(staticDir) || !existsSync(file)) return report(pointer, `"${image.src}" does not exist in static/`);
	if (extname(file).toLowerCase() !== '.png' || typeof image.sizes !== 'string') return;
	const png = readFileSync(file);
	if (png.length < 24 || png.toString('latin1', 12, 16) !== 'IHDR') return report(pointer, `"${image.src}" is not a PNG file`);
	const actual = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
	if (!image.sizes.toLowerCase().split(/\s+/).includes(actual))
		report(pointer, `"${image.src}" is ${actual}, but sizes says "${image.sizes}"`);
}

if (findings.length > 0) {
	for (const finding of findings) console.error(finding);
	console.error(`\n${findings.length} manifest problem(s).`);
	process.exit(1);
}
console.log(`${relative(root, manifestPath)}: valid.`);
