export type QuantityValue =
	{ kind: 'number'; value: number } | { kind: 'range'; start: number; end: number } | { kind: 'text'; value: string };

export interface Quantity {
	value: QuantityValue;
	unit: string | null;
	scalable: boolean;
}

export interface RecipeIngredient {
	name: string;
	quantity: Quantity | null;
	note: string | null;
	optional: boolean;
	hidden: boolean;
	// A referenced recipe's path from the collection root, without `.cook`.
	reference: string | null;
	// `@&name`: refers back to an earlier definition.
	isReference: boolean;
}

export interface RecipeCookware {
	name: string;
	quantity: Quantity | null;
	note: string | null;
	optional: boolean;
}

export interface RecipeTimer {
	name: string | null;
	quantity: Quantity | null;
	seconds: number | null;
}

export type StepItem =
	| { type: 'text'; value: string }
	| { type: 'ingredient'; index: number }
	| { type: 'cookware'; index: number }
	| { type: 'timer'; index: number }
	| { type: 'quantity'; quantity: Quantity };

export interface Step {
	number: number;
	items: StepItem[];
}

type SectionContent = { type: 'step'; step: Step } | { type: 'note'; text: string };

export interface Section {
	name: string | null;
	content: SectionContent[];
}

interface RecipeTime {
	total: number | null;
	prep: number | null;
	cook: number | null;
}

export interface RecipeMeta {
	title: string | null;
	description: string | null;
	tags: string[];
	servings: number | null;
	servingsLabel: string | null;
	author: string | null;
	sourceName: string | null;
	sourceUrl: string | null;
	course: string | null;
	cuisine: string | null;
	difficulty: string | null;
	diet: string[];
	time: RecipeTime;
	image: string | null;
	locale: string | null;
	// The amounts of the `yield` key with a number, with or without a unit (`500 g`, `500%g`, `1-2 loaves`).
	yield: Quantity[];
	custom: Record<string, unknown>;
}

export interface ParsedRecipe {
	meta: RecipeMeta;
	ingredients: RecipeIngredient[];
	cookware: RecipeCookware[];
	timers: RecipeTimer[];
	sections: Section[];
	warnings: string[];
}

export interface RecipeSummary {
	path: string;
	name: string;
	folder: string;
	title: string;
	description: string | null;
	tags: string[];
	image: string | null;
	servings: number | null;
	yield: Quantity[];
	totalTime: number | null;
	course: string | null;
	cuisine: string | null;
	ingredients: string[];
	hasErrors: boolean;
}

export type UnitSystem = 'original' | 'metric' | 'imperial';
