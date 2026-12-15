// Prints the redundancy report from the Stryker JSON report of stryker.redundancy.config.mjs.
// It also writes the report text next to the JSON report.
// Usage: node scripts/redundancy-report.mjs [Stryker JSON report]. npm run report:redundancy runs Stryker first.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { analyse } from '../tooling/redundancy.ts';

const strykerPath = process.argv[2] ?? 'reports/redundancy/mutation.json';
const { text } = analyse({ stryker: JSON.parse(readFileSync(strykerPath, 'utf8')) });
writeFileSync(path.join(path.dirname(strykerPath), 'report.txt'), text);
process.stdout.write(text);
