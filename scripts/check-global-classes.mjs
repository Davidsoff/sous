// Fails if one Svelte file styles a class with an unscoped :global() and another Svelte file uses or styles the same class.
// After a client navigation, that style changes the elements of the other file. A fresh page load does not show the problem.
import { globSync, readFileSync } from 'node:fs';
import { sharedGlobalClasses } from '../tooling/global-classes.ts';

// The check sees only the first class of a selector, because a stricter rule reports the safe :global(.workspace .views).
// In the markup, it sees only the class names in a class attribute.
const files = globSync('src/**/*.svelte').map((name) => ({ name, source: readFileSync(name, 'utf8') }));
const problems = sharedGlobalClasses(files);
for (const { file, line, className, others } of problems) {
	console.error(`${file}:${String(line)}: :global(.${className}) also reaches ${others.join(', ')}.`);
}
if (problems.length > 0) {
	console.error('check-global-classes: Put a class of the component before :global(), or give the class a name that no other file uses.');
	process.exit(1);
}
console.log(`check-global-classes: no global class is shared between ${String(files.length)} Svelte files.`);
