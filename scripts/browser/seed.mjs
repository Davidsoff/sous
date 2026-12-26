// Usage: node scripts/browser/seed.mjs <new or empty dir> [--today YYYY-MM-DD] [--many N] [--subtract]
// Makes a recipe repository for the browser review and the screenshots. All dates are relative to today in UTC.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { recipes, reviewWeek } from './shared.mjs';

const { values, positionals } = parseArgs({
	options: { today: { type: 'string' }, many: { type: 'string', default: '0' }, subtract: { type: 'boolean', default: false } },
	allowPositionals: true
});
const [target] = positionals;
if (!target) throw new Error('Usage: node scripts/browser/seed.mjs <new or empty dir> [--today YYYY-MM-DD] [--many N] [--subtract]');
if (existsSync(target) && readdirSync(target).length > 0) throw new Error(`${target} is not empty`);
const now = new Date();
const today = values.today ?? now.toISOString().slice(0, 10);
mkdirSync(target, { recursive: true });

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/**
@param {string} date
@param {number} days
*/
function plus(date, days) {
	const moved = new Date(Date.parse(date) + days * DAY_MS);
	return moved.toISOString().slice(0, 10);
}
/**
@param {string} date
*/
function weekday(date) {
	const day = new Date(date);
	return (day.getUTCDay() + 6) % 7;
}
/**
@param {string} date
*/
function isoWeek(date) {
	const thursday = plus(date, 3 - weekday(date));
	const year = thursday.slice(0, 4);
	const week = 1 + Math.floor((Date.parse(thursday) - Date.parse(`${year}-01-01`)) / (7 * DAY_MS));
	return `${year}-W${String(week).padStart(2, '0')}`;
}

/**
@param {string[]} command
@param {Record<string, string>} [env]
*/
function git(command, env = {}) {
	execFileSync('git', command, {
		cwd: target,
		stdio: 'pipe',
		env: { PATH: process.env.PATH, HOME: target, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...env }
	});
}
/**
@param {string} file
@param {string} text
*/
function write(file, text) {
	mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
	writeFileSync(path.join(target, file), text);
}
/**
@param {string} recipePath
@param {string} image
*/
function photo(recipePath, image) {
	copyFileSync(path.join(import.meta.dirname, 'photos', image), path.join(target, `${recipePath}.jpg`));
}
// Each commit is one day later than the commit before it, and all are in the past.
const commitDays = Array.from({ length: 40 }, (_, index) => plus(today, index - 40)).values();
/**
@param {string} message
@param {string} [author]
*/
function commit(message, author = 'Alex Morgan') {
	git(['add', '-A']);
	const when = `${commitDays.next().value ?? today}T18:12:00Z`;
	git(['commit', '-qm', message], {
		GIT_AUTHOR_DATE: when,
		GIT_COMMITTER_DATE: when,
		GIT_AUTHOR_NAME: author,
		GIT_AUTHOR_EMAIL: `${author.split(' ', 1)[0].toLowerCase()}@home.example`,
		GIT_COMMITTER_NAME: 'Sous',
		GIT_COMMITTER_EMAIL: 'sous@home.example'
	});
}
/**
@param {string} title
@param {string} meta
@param {string} body
*/
function recipe(title, meta, body) {
	return `---\ntitle: ${title}\n${meta.trim()}\n---\n\n${body.trim()}\n`;
}

// Two recipes with the same title.
const mainGratin = 'Mains/Potato Gratin';
const sideGratin = 'Sides/Potato Gratin';

git(['init', '-q', '-b', 'main']);
/**
@param {number} garlic
@param {number} minutes
@param {string} extra
*/
function sauce(garlic, minutes, extra) {
	return recipe(
		'Tomato Sauce',
		'description: The base for pasta and pizza.\nservings: 4\ntime: 40 minutes\ntags: [basics, vegetarian, freezer]',
		`
Warm the @olive oil{3%tbsp} in a #saucepan{}. Add the @garlic{${String(garlic)}%cloves}(sliced) and cook for ~{2%minutes}.

Add the @tomatoes{800%g}(crushed) and @salt{1%tsp}. Simmer for ~sauce{${String(minutes)}%minutes}.${extra}`
	);
}
write(`${recipes.sauce}.cook`, sauce(2, 20, ''));
commit('Add Tomato Sauce');
write(`${recipes.sauce}.cook`, sauce(3, 25, ''));
commit('More garlic, and a longer simmer', 'Sam Rivera');
write(`${recipes.sauce}.cook`, sauce(3, 30, '\n\nTear in the @basil{1%bunch} at the end.'));
commit('Finish with basil');

write(
	`${recipes.pomodoro}.cook`,
	recipe(
		'Spaghetti al Pomodoro',
		'description: The weeknight classic, with a sauce that simmers while you set the table.\nservings: 2\ntime: 30 minutes\ntags: [pasta, vegetarian, quick]',
		`
Bring a large #pot{} of salted water to the boil. Finely chop the @onion{1} and slice the @garlic{2%cloves}.

Warm the @olive oil{2%tbsp} in a wide #pan{}. Cook the onion for ~onion{8%minutes}, then add the garlic for ~{1%minute}.

Stir in the @tomatoes{400%g}(crushed) and simmer for ~sauce{15%minutes}.

Cook the @spaghetti{200%g} for ~pasta{9%minutes}, and keep a cup of the cooking water.

Toss the pasta with the sauce. Finish with the @parmesan{40%g} and @?basil{1%handful}.`
	)
);
photo(recipes.pomodoro, 'lemon-pasta.jpg');
commit('Add Spaghetti al Pomodoro');
write(
	`${recipes.longTitle}.cook`,
	recipe(
		'Lemon Roast Chicken with a Very Long Title for Wrapping Checks',
		'servings: 4\ntime: 1 hour 30 minutes\ntags: [chicken, weekend, one pan, gluten free]',
		`
Heat the #oven{} to 200°C. Rub the @chicken{1.5%kg} with the @butter{50%g}, @lemons{2} and @salt{2%tsp}.

Roast for ~chicken{70%minutes}. Rest for ~{10%minutes} before you carve. Serve with the @new potatoes{800%g}.`
	)
);
commit('Add Lemon Roast Chicken');
write(
	`${mainGratin}.cook`,
	recipe(
		'Potato Gratin',
		'servings: 4\ntime: 1 hour 15 minutes\ntags: [comfort, vegetarian]',
		`
Slice the @potatoes{1%kg} thinly. Warm the @creme fraiche{200%ml} with the @milk{150%ml} and @garlic{1%clove}.

Layer in a #baking dish{} with the @gruyere{120%g}. Bake at 180°C for ~gratin{60%minutes}.`
	)
);
write(
	`${sideGratin}.cook`,
	recipe(
		'Potato Gratin',
		'servings: 6\ntime: 50 minutes\ntags: [side]',
		`
Slice the @potatoes{600%g} and the @leeks{2}. Cover with the @vegetable stock{300%ml} and dot with @butter{30%g}.

Bake at 200°C for ~gratin{45%minutes}.`
	)
);
write(
	'Mains/Split Pea Soup.cook',
	recipe(
		'Split Pea Soup',
		'servings: 4\ntime: 1 hour 45 minutes\ntags: [soup, winter, freezer]',
		`
Simmer the @split peas{500%g} in @vegetable stock{2%l} for ~peas{1%hour}. Add the @carrots{300%g} and @leeks{1}.

Cook for ~{30%minutes}. Stir in the @creme fraiche{200%ml} and serve with @rye bread{4%slices}.`
	)
);
photo('Mains/Split Pea Soup', 'tomato-soup.jpg');
commit('Add the winter recipes', 'Sam Rivera');
write(
	'Mains/Baked Ziti.cook',
	recipe(
		'Baked Ziti',
		'servings: 4\ntime: 55 minutes\ntags: [pasta, comfort]',
		`
Make the @./Basics/Tomato Sauce{1}. Boil the @ziti{400%g} for ~{8%minutes}.

Mix with the @ricotta{250%g} and top with the @mozzarella{200%g}. Bake for ~{25%minutes}.`
	)
);
write(
	`${recipes.withErrors}.cook`,
	recipe(
		'Chilli with Errors',
		'servings: 4\ntime: 1 hour\ntags: [beans]',
		`Fry the @&minced beef{400%g} for ~{10%minutes}.\n\nAdd the @kidney beans{400%g}.`
	)
);
write(
	'Salads/Greek Salad.cook',
	recipe(
		'Greek Salad',
		'servings: 2\ntime: 15 minutes\ntags: [salad, vegetarian, quick]',
		`Cut the @tomatoes{400%g} and @cucumber{1} into chunks. Add the @olives{80%g}, @feta{150%g} and @olive oil{3%tbsp}.`
	)
);
photo('Salads/Greek Salad', 'greek-salad.jpg');
write(
	'Breakfast/Berry Pancakes.cook',
	recipe(
		'Berry Pancakes',
		'servings: 4\ntime: 25 minutes\ntags: [sweet, weekend]',
		`Whisk the @plain flour{250%g}, @milk{300%ml} and @eggs{2}. Rest for ~batter{5%minutes}.\n\nCook in the @butter{30%g} for ~{2%minutes} on each side. Top with @mixed berries{200%g}.`
	)
);
photo('Breakfast/Berry Pancakes', 'pancakes.jpg');
write(`${recipes.bare}.cook`, 'Toast the @rye bread{2%slices} for ~{3%minutes}. Spread with @butter{10%g}.\n');
const styles = ['Quick', 'Slow Cooked', 'Smoky', 'Crispy', 'Grandmother’s'];
const dishes = ['Leek Tart', 'Bean Stew', 'Fish Pie', 'Rice Bowl', 'Mushroom Stew with Polenta', 'Dal', 'Pie'];
for (let index = 1; index <= Number(values.many); index++) {
	const title = `${String(styles[index % 5])} ${String(dishes[index % 7])} ${String(index)}`;
	const meta = `servings: 4\ntime: ${String(10 + (index % 9) * 10)} minutes\ntags: [many]`;
	write(`Many ${String(1 + (index % 6))}/${title}.cook`, recipe(title, meta, `Cook the @rice{${String(index)}%g}.`));
}
commit('Add the rest of the recipes');

const servings = (/** @type {number} */ count) => `{${String(count)}%servings}`;
const head = (/** @type {string} */ date) => `${String(DAY_NAMES[weekday(date)])} (${date})`;
/**
@param {string} week
@param {string} frontMatter
@param {[string, ...string[]][]} days The heading and the meals of each day.
*/
function writeMenu(week, frontMatter, days) {
	const title = `Week ${String(Number(week.slice(6)))}, ${week.slice(0, 4)}`;
	const sections = days.map(([heading, ...meals]) => [`== ${heading} ==`, ...meals].join('\n\n'));
	write(`Plans/${week}.menu`, `---\ntitle: ${title}\n${frontMatter}---\n\n${sections.join('\n\n')}\n`);
}

const monday = plus(today, -weekday(today));
const current = isoWeek(today);
const next = isoWeek(plus(today, 7));
if (![current, next].includes(reviewWeek)) {
	writeMenu(reviewWeek, 'dinner servings: 3\ndinner servings by day:\n  2026-12-04: 6\n', [
		[head('2026-11-30'), `Dinner: @./${recipes.pomodoro}${servings(3)}`],
		[head('2026-12-02'), `Lunch: @./${sideGratin}{}`, `Dinner: @./${recipes.longTitle}${servings(3)}, @./Salads/Greek Salad${servings(3)}`],
		[head('2026-12-04'), `Dinner: @./Mains/Baked Ziti${servings(6)}, @garlic bread{1}`],
		[head('2026-12-05'), 'Breakfast: @./Breakfast/Berry Pancakes{}', 'Dinner: @./Mains/Deleted Stew{}']
	]);
}

// Today has the main case. The other six days take the slots in calendar order, so the week works on each weekday.
const slots = [
	[`Lunch: @./${recipes.bare}{}`, `Dinner: @./Mains/Split Pea Soup${servings(3)}`],
	[`Dinner: @./${recipes.longTitle}${servings(3)}`],
	[`Dinner: @takeaway sushi{}, @./Mains/Deleted Stew{}`], // a loose item and a path without a recipe
	[`Dinner: @./${mainGratin}${servings(5)}, @./${recipes.pomodoro}${servings(5)}`], // the second day of the pomodoro; 5 servings
	null, // nothing planned
	['Breakfast: @./Breakfast/Berry Pancakes{}', `Lunch: @./${sideGratin}{}`] // no dinner; the second gratin
];
const thisWeek = [];
let slot = 0;
let changedDay = today;
for (let index = 0; index < 7; index++) {
	const date = plus(monday, index);
	if (date === today) thisWeek.push([head(date), `Dinner: @./${recipes.pomodoro}${servings(3)}, @./Salads/Greek Salad${servings(3)}`]);
	else {
		const meals = slots[slot++];
		if (meals) thisWeek.push([head(date), ...meals]);
		if (slot === 4) changedDay = date;
	}
}
writeMenu(current, `dinner servings: 3\ndinner servings by day:\n  ${changedDay}: 5\n`, thisWeek);
const nextMonday = plus(monday, 7);
const nextFriday = plus(monday, 11);
writeMenu(next, 'dinner servings: 3\n', [
	[head(nextMonday), `Dinner: @./${mainGratin}${servings(3)}`],
	['Wednesday', `Dinner: @./Mains/Baked Ziti${servings(3)}`], // written by hand, without a date
	[head(nextFriday), `Dinner: @./Mains/Split Pea Soup${servings(3)}, @garlic bread{1}`]
]);
// The week menu, a recipe added on its own (planned next week), and loose items. Garlic and potatoes stay unchecked.
write('.shopping-list', `./Plans/${current}.menu\n./Mains/Baked Ziti\nkitchen roll{2}\nbananas{6}\n`);
write('.shopping-checked', '+ onion\n+ carrots\n+ kitchen roll\n');
// Bananas are partly in basket, and lemons are fully in basket.
write('.shopping-in-basket', '+ albert-heijn bananas{2}\n+ albert-heijn lemons{5}\n');
write('.gitattributes', '.shopping-checked merge=union\n.shopping-in-basket merge=union\n');
write(
	'config/aisle.conf',
	`[Fruit & vegetables]\ntomatoes\nonion|onions\ngarlic\nlemons|lemon\npotatoes\nnew potatoes\nleeks\ncarrots\ncucumber\nbasil\nbananas\n\n[Dairy & eggs]\nbutter\nparmesan\ncreme fraiche\nmilk\ngruyere\neggs\nfeta\nmozzarella\nricotta\n\n[Pasta & tins]\nspaghetti\nziti\nsplit peas\nolives\n\n[Oils & spices]\nolive oil\nsalt\n`
);
const day = (/** @type {number} */ days) => plus(today, days);
write(
	'config/pantry.conf',
	`[Fridge]
yoghurt = { quantity = "500%g", expire = "${day(-2)}" }
cream = { quantity = "200%ml", expire = "${day(0)}" }
feta = { quantity = "100%g", expire = "${day(3)}" }
eggs = { quantity = "6", expire = "${day(6)}" }
milk = { quantity = "1%l", expire = "${day(7)}" }
butter = { quantity = "80%g", low = "100%g", expire = "${day(24)}" }

[Cupboard]
spaghetti = { quantity = "500%g", low = "250%g" }
olive_oil = { quantity = "750%ml" }
split_peas = { quantity = "200%g", low = "250%g" }
kidney_beans = { quantity = "800%g", expire = "${day(400)}" }

[Freezer]
mixed_berries = { quantity = "500%g" }
rye_bread = { quantity = "2%slices", expire = "${day(1)}" }
`
);
write('config/sous.toml', `pantry_subtraction = "${values.subtract ? 'subtract' : 'show'}"\nsupermarkets = ["albert-heijn", "picnic"]\n`);
write(
	'config/product-matches.toml',
	`[albert-heijn.bananas]\nid = "1001"\nname = "AH bananen"\n\n[albert-heijn.potatoes]\nid = "1002"\nname = "AH kruimige aardappelen met een lange naam voor de controle van de regels"\npack_size = "2 kg"\n\n[albert-heijn."new potatoes"]\nid = "1002"\nname = "AH kruimige aardappelen met een lange naam voor de controle van de regels"\npack_size = "2 kg"\n\n[albert-heijn.butter]\nid = "1003"\nname = "AH boter die niet meer in het bestand staat"\npack_size = "250 g"\n\n[albert-heijn.feta]\nnever_here = true\n`
);
commit('Plan the week');
console.log(JSON.stringify({ today, current, next }));
