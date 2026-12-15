// Prints the redundancy report and writes its text to reports/redundancy/report.txt.
// The sources are the Stryker JSON report of stryker.redundancy.config.mjs and the per-test coverage file of vitest.per-test-coverage.config.ts.
// Usage: node scripts/redundancy-report.mjs [--stryker <file>] [--coverage <file>].
// With no option, it reads both default files. npm run report:redundancy makes them first.
// With one option, the report has the facts of that file only.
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
