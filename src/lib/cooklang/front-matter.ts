import { isMap, parse as parseYaml, parseDocument, type Document, type Node, type Pair } from 'yaml';
import { defined } from './defined';

interface FrontMatter {
	meta: Record<string, unknown>;
	body: string;
	// Why `meta` does not hold the front matter. A write would then lose it.
	problem: string | null;
}

interface YamlPart {
	yaml: string;
	// The position of `yaml` and of the body in the text.
	start: number;
	body: number;
	lineEnd: string;
}

// The line end that the text uses.
export function lineEndOf(text: string): string {
	return text.includes('\r\n') ? '\r\n' : '\n';
}

function yamlPart(text: string): YamlPart | null {
	const match = /^---[\t ]*\r?\n(?<yaml>[\s\S]*?)\r?\n---[\t ]*(?:\r?\n|$)/v.exec(text);
	if (!match?.groups) return null;
	const { yaml } = match.groups;
	return { yaml: defined(yaml), start: text.indexOf('\n') + 1, body: match[0].length, lineEnd: lineEndOf(text) };
}

// The first line of a YAML error ends with a colon, because the next lines show the text of the file.
function yamlProblem(error: unknown): string {
	const [line] = (error as Error).message.split('\n', 1) as [string];
	return line.replace(/:$/v, '');
}

export function splitFrontMatter(text: string): FrontMatter {
	const part = yamlPart(text);
	if (!part) return { meta: {}, body: text, problem: null };
	const body = text.slice(part.body);
	let parsed: unknown;
	try {
		// The empty line stands for the `---` line, so an error gives the line in the file.
		parsed = parseYaml(`\n${part.yaml}`);
	} catch (error) {
		return { meta: {}, body, problem: yamlProblem(error) };
	}
	const meta = parsed ?? {};
	return typeof meta === 'object' && !Array.isArray(meta)
		? { meta: meta as Record<string, unknown>, body, problem: null }
		: { meta: {}, body, problem: 'it must have keys with values' };
}

// The place of a value: a key, or a key and a date in the map of that key.
type Path = [string] | [string, string];

interface PairPlace {
	key: string;
	start: number;
	value: number;
	end: number;
}

// Null if the node is not a map with one `key: value` below the other.
function placesOf(yaml: string, node: unknown): PairPlace[] | null {
	if (!isMap(node) || node.flow) return null;
	const places: PairPlace[] = [];
	for (const { key, value } of node.items as Pair<Node, Node | null>[]) {
		if (!key.range || !value?.range) return null;
		const [start, end] = value.range;
		places.push({ key: String(key), start: key.range[0], value: start, end: start + yaml.slice(start, end).trimEnd().length });
	}
	return places;
}

function withoutPair(yaml: string, { start, end }: PairPlace): string {
	const before = yaml.slice(0, start);
	const after = yaml.slice(end).replace(/^[\t ]+/v, '');
	// A comment behind the value stays.
	if (after.startsWith('#')) return before + after;
	const lineEnd = yaml.indexOf('\n', end);
	const lines = before.slice(0, before.lastIndexOf('\n') + 1);
	return lineEnd === -1 ? lines.trimEnd() : lines + yaml.slice(lineEnd + 1);
}

// Puts the line before the pair `next`, or behind the last pair.
function withNewPair({ yaml, lineEnd }: YamlPart, places: PairPlace[], line: string, next?: PairPlace): string {
	const first = defined(places[0]).start;
	const separator = lineEnd + yaml.slice(yaml.lastIndexOf('\n', first) + 1, first);
	const added = line.split('\n').join(separator);
	if (next) return yaml.slice(0, next.start) + added + separator + yaml.slice(next.start);
	const { end } = defined(places.at(-1));
	const at = end + yaml.slice(end).search(/\r?\n|$/v);
	return yaml.slice(0, at) + separator + added + yaml.slice(at);
}

function withNewValue(yaml: string, { value: start, end }: PairPlace, value: number): string {
	if (start < end) return yaml.slice(0, start) + String(value) + yaml.slice(end);
	const colon = yaml.lastIndexOf(':', start) + 1;
	return `${yaml.slice(0, colon)} ${String(value)}${yaml.slice(colon)}`;
}

function withPair(part: YamlPart, places: PairPlace[], key: string, value: number | null, next?: PairPlace): string | null {
	const { yaml } = part;
	const place = places.find((each) => each.key === key);
	if (!place) return withNewPair(part, places, `${key}: ${String(value)}`, next);
	if (yaml.slice(place.value, place.end).includes('\n')) return null;
	return value === null ? withoutPair(yaml, place) : withNewValue(yaml, place, value);
}

// Changes only the line of the value. Null if the YAML is not simple enough for that.
function withLine(part: YamlPart, document: Document, [key, date]: Path, value: number | null): string | null {
	const places = placesOf(part.yaml, document.contents);
	if (!places) return null;
	if (date === undefined) return withPair(part, places, key, value);
	if (!document.has(key)) return withNewPair(part, places, `${key}:\n  ${date}: ${String(value)}`);
	const days = placesOf(part.yaml, document.get(key));
	if (!days) return null;
	const next = days.find((each) => each.key > date);
	return withPair(part, days, date, value, next);
}

// Writes the whole YAML again. This keeps the values and the comments, but not each space.
function rewritten(document: Document, path: Path, value: number | null): string {
	const [key, date] = path;
	if (!isMap(document.contents)) document.contents = document.createNode({});
	if (date !== undefined && !isMap(document.get(key))) document.delete(key);
	if (value === null) document.deleteIn(path);
	else document.setIn(path, value);
	return document.toString({ lineWidth: 0 }).trimEnd();
}

// Sets one value in the front matter, or removes it if the value is null. The other lines stay as they are.
export function setFrontMatterValue(text: string, path: Path, value: number | null): string {
	const lineEnd = lineEndOf(text);
	const part = yamlPart(text) ?? { yaml: '', start: 0, body: 0, lineEnd };
	const document = parseDocument(part.yaml);
	if (value === null && !document.hasIn(path)) return text;
	const [key] = path;
	const map = document.get(key);
	const isLastDate = value === null && isMap(map) && map.items.length === 1;
	const yaml = withLine(part, document, path, value) ?? rewritten(document, path, value).split('\n').join(lineEnd);
	if (part.body === 0) return ['---', yaml, '---', '', text].join(lineEnd);
	if (yaml === '') return text.slice(part.body).replace(/^\r?\n/v, '');
	const result = text.slice(0, part.start) + yaml + text.slice(part.start + part.yaml.length);
	return isLastDate ? setFrontMatterValue(result, [key], null) : result;
}
