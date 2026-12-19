// Usage: node scripts/redundancy-report.mjs [--stryker <file>] [--coverage <file>]. Prints the report and writes it to reports/redundancy/report.txt.
// With no option, it reads the files that npm run report:redundancy makes. With one option, the report has the facts of that file only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { analyse } from '../tooling/redundancy.ts';

const { values } = parseArgs({ options: { stryker: { type: 'string' }, coverage: { type: 'string' } } });
const paths =
	values.stryker === undefined && values.coverage === undefined
		? { stryker: 'reports/redundancy/mutation.json', coverage: 'reports/redundancy/coverage/per-test.json' }
		: values;
const read = (/** @type {string | undefined} */ file) => (file === undefined ? undefined : JSON.parse(readFileSync(file, 'utf8')));
const { text } = analyse({ stryker: read(paths.stryker), coverage: read(paths.coverage) });
mkdirSync('reports/redundancy', { recursive: true });
writeFileSync('reports/redundancy/report.txt', text);
process.stdout.write(text);
