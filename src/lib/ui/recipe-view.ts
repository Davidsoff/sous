import { addQuantities, convertQuantity, quantityText, scaleQuantity } from '../cooklang/quantity';
import type { ParsedRecipe, Quantity, Step, UnitSystem } from '../cooklang/types';

export function servingsFactor(base: number | null, target: number | null): number {
	const from = base ?? 0;
	const to = target ?? 0;
	return from > 0 && to > 0 ? to / from : 1;
}

function displayAmount(quantity: Quantity, factor: number, system: UnitSystem): string;
function displayAmount(quantity: Quantity | null, factor: number, system: UnitSystem): string | null;
function displayAmount(quantity: Quantity | null, factor: number, system: UnitSystem): string | null {
	const scaled = scaleQuantity(quantity, factor);
	return scaled && quantityText(convertQuantity(scaled, system));
}

// Cook mode matches these keys to highlight the ingredients of a step.
export function ingredientKey(ingredient: Pick<ParsedRecipe['ingredients'][number], 'name' | 'reference' | 'optional'>): string {
	return `${ingredient.name.toLowerCase()}|${ingredient.reference ?? ''}|${String(ingredient.optional)}`;
}

export interface IngredientRow {
	key: string;
	name: string;
	amount: string | null;
	notes: string[];
	optional: boolean;
	reference: string | null;
}

// Hidden ingredients are left out; repeats of one ingredient are added up.
export function ingredientRows(recipe: ParsedRecipe, factor: number, system: UnitSystem): IngredientRow[] {
	const rows = new Map<string, { row: IngredientRow; quantities: (Quantity | null)[] }>();
	const order: { row: IngredientRow; quantities: (Quantity | null)[] }[] = [];
	for (const ingredient of recipe.ingredients) {
		if (ingredient.hidden || ingredient.isReference) continue;
		const key = ingredientKey(ingredient);
		let entry = rows.get(key);
		if (!entry) {
			entry = {
				row: { key, name: ingredient.name, amount: null, notes: [], optional: ingredient.optional, reference: ingredient.reference },
				quantities: []
			};
			rows.set(key, entry);
			order.push(entry);
		}
		const scaled = scaleQuantity(ingredient.quantity, factor);
		entry.quantities.push(scaled && convertQuantity(scaled, system));
		if (ingredient.note && !entry.row.notes.includes(ingredient.note)) entry.row.notes.push(ingredient.note);
	}
	return order.map(({ row, quantities }) => {
		// Adding picks the clearest unit, which would turn a single 1500 ml into 1.5 l.
		const present = quantities.filter((q): q is Quantity => q !== null);
		const amounts = (present.length > 1 ? addQuantities(present) : present).map((q) => displayAmount(q, 1, 'original'));
		return { ...row, amount: amounts.length > 0 ? amounts.join(' + ') : null };
	});
}

export type StepPiece =
	| { kind: 'text'; text: string }
	| { kind: 'ingredient'; index: number; name: string; amount: string | null; note: string | null }
	| { kind: 'cookware'; name: string }
	| { kind: 'timer'; index: number; label: string; name: string | null; seconds: number | null }
	| { kind: 'quantity'; text: string };

export function stepPieces(recipe: ParsedRecipe, step: Step, factor: number, system: UnitSystem): StepPiece[] {
	return step.items.map((item): StepPiece => {
		switch (item.type) {
			case 'text': {
				return { kind: 'text', text: item.value };
			}
			case 'ingredient': {
				const ingredient = recipe.ingredients.at(item.index);
				if (!ingredient) throw new Error(`The step uses ingredient ${String(item.index)}, which the recipe does not have.`);
				return {
					kind: 'ingredient',
					index: item.index,
					name: ingredient.name,
					amount: displayAmount(ingredient.quantity, factor, system),
					note: ingredient.note
				};
			}
			case 'cookware': {
				const cookware = recipe.cookware.at(item.index);
				if (!cookware) throw new Error(`The step uses cookware ${String(item.index)}, which the recipe does not have.`);
				return { kind: 'cookware', name: cookware.name };
			}
			case 'timer': {
				const timer = recipe.timers.at(item.index);
				if (!timer) throw new Error(`The step uses timer ${String(item.index)}, which the recipe does not have.`);
				const label = (timer.quantity && quantityText(timer.quantity)) ?? timer.name ?? 'timer';
				return { kind: 'timer', index: item.index, label, name: timer.name, seconds: timer.seconds };
			}
			// Inline amounts such as oven temperatures don't scale with servings.
			case 'quantity': {
				return { kind: 'quantity', text: displayAmount(item.quantity, 1, system) };
			}
		}
	});
}

export interface NumberedStep {
	section: string | null;
	step: Step;
	notes: string[];
}

// Each step carries the notes written just before it.
export function allSteps(recipe: ParsedRecipe): NumberedStep[] {
	const steps: NumberedStep[] = [];
	for (const section of recipe.sections) {
		let notes: string[] = [];
		for (const content of section.content) {
			if (content.type === 'note') {
				notes.push(content.text);
			} else {
				steps.push({ section: section.name, step: content.step, notes });
				notes = [];
			}
		}
	}
	return steps;
}

export function stepText(pieces: StepPiece[]): string {
	return pieces
		.map((piece) => {
			switch (piece.kind) {
				case 'text':
				case 'quantity': {
					return piece.text;
				}
				case 'ingredient':
				case 'cookware': {
					return piece.name;
				}
				case 'timer': {
					return piece.label;
				}
			}
		})
		.join('');
}
