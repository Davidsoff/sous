// Validates the web app manifest against tools/schemas/web-manifest.schema.json (SchemaStore, draft-07).
// It also checks that each image the manifest names exists in static/ and, for PNG, has the declared size.
// Usage: node scripts/check-manifest.mjs [manifest path]. Offline. Exits 1 on any finding.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const root = fileURLToPath(new URL('..', import.meta.url));
const staticDirectory = path.join(root, 'static');
const manifestPath = process.argv[2] ?? path.join(staticDirectory, 'manifest.webmanifest');
const schema = JSON.parse(readFileSync(path.join(root, 'tools/schemas/web-manifest.schema.json'), 'utf8'));

const findings = [];
const report = (/** @type {string} */ where, /** @type {string} */ message) => {
	findings.push(`${path.relative(root, manifestPath)} ${where}: ${message}`.replace(' :', ':'));
};

let manifest;
try {
	manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (error) {
	report('', `cannot read the manifest as JSON: ${error instanceof Error ? error.message : String(error)}`);
}

if (manifest !== undefined) {
	const ajv = new Ajv({ allErrors: true, strict: true });
	addFormats(ajv);
	const isValid = ajv.compile(schema);
	if (!isValid(manifest) && isValid.errors != null) {
		for (const error of isValid.errors) report(error.instancePath || '/', `${String(error.message)} (${error.schemaPath})`);
	}
	for (const { pointer, image } of images(manifest)) checkImage(pointer, image);
}

function images(value) {
	const list = (pointer, entries) =>
		Array.isArray(entries) ? entries.map((image, index) => ({ pointer: `${String(pointer)}/${String(index)}`, image })) : [];
	const shortcuts = Array.isArray(value.shortcuts) ? value.shortcuts : [];
	return [
		...list('/icons', value.icons),
		...list('/screenshots', value.screenshots),
		...shortcuts.flatMap((shortcut, index) => list(`/shortcuts/${String(index)}/icons`, shortcut?.icons))
	];
}

function checkImage(pointer, image) {
	if (typeof image?.src !== 'string') return;
	const url = new URL(image.src, 'https://sous.invalid/manifest.webmanifest');
	if (url.origin !== 'https://sous.invalid') {
		report(pointer, `"${String(image.src)}" is not on the same origin; Sous serves its icons from static/`);
		return;
	}
	const file = path.join(staticDirectory, decodeURIComponent(url.pathname));
	if (!file.startsWith(staticDirectory) || !existsSync(file)) {
		report(pointer, `"${String(image.src)}" does not exist in static/`);
		return;
	}
	if (path.extname(file).toLowerCase() !== '.png' || typeof image.sizes !== 'string') return;
	const png = readFileSync(file);
	if (png.length < 24 || png.toString('latin1', 12, 16) !== 'IHDR') {
		report(pointer, `"${String(image.src)}" is not a PNG file`);
		return;
	}
	const actual = `${String(png.readUInt32BE(16))}x${String(png.readUInt32BE(20))}`;
	if (!image.sizes.toLowerCase().split(/\s+/v).includes(actual))
		report(pointer, `"${String(image.src)}" is ${actual}, but sizes says "${String(image.sizes)}"`);
}

if (findings.length > 0) {
	for (const finding of findings) console.error(finding);
	console.error(`\n${String(findings.length)} manifest problem(s).`);
	process.exit(1);
}
console.log(`${path.relative(root, manifestPath)}: valid.`);
