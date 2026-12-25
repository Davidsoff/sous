#!/usr/bin/env bash
# Runs Stryker on the named files only: npm run test:mutation:files -- <file>...
# The incremental file goes to a new temporary directory, so reports/stryker-incremental.json stays the same.
set -euo pipefail

if (($# == 0)); then
	printf 'Usage: npm run test:mutation:files -- <file>...\n' >&2
	exit 2
fi

# --mutate replaces the mutate list of stryker.config.mjs, so refuse each file that the list leaves out.
mutate="$(
	node --input-type=module - "$@" <<'JS'
import { matchesGlob, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { default: config } = await import(pathToFileURL(resolve('stryker.config.mjs')).href);
const files = process.argv.slice(2).map((file) => relative(process.cwd(), resolve(file)));
const isMutated = (file) =>
	config.mutate.reduce((isIn, glob) => (glob.startsWith('!') ? isIn && !matchesGlob(file, glob.slice(1)) : isIn || matchesGlob(file, glob)), false);
const refused = files.filter((file) => !isMutated(file));
for (const file of refused) console.error(`mutate-files: ${file} is not in the mutate list of stryker.config.mjs. Stryker does not mutate it.`);
if (refused.length > 0) process.exit(2);
// Stryker reads each file as a glob and turns a backslash into a slash, so put each glob character in a class: [...path] -> [[]...path[]].
console.log(files.map((file) => file.replaceAll(/[*?\(\)\[\]\{\}]/gv, '[$&]')).join(','));
JS
)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Not npx: npx passes the arguments through a shell, which expands the bracket globs.
bash scripts/lock.sh node_modules/.bin/stryker run --mutate "$mutate" --force --incrementalFile "$work/stryker-incremental.json" &
# Bash handles a signal only after a foreground command ends, and Stryker would keep the lock until then.
trap 'kill "$!"' TERM HUP
wait "$!"
