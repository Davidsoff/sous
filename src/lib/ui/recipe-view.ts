import { addQuantities, convertQuantity, formatQuantity, scaleQuantity } from '../cooklang/quantity';
import type { ParsedRecipe, Quantity, Step, UnitSystem } from '../cooklang/types';

export function servingsFactor(base: number | null, target: number | null): number {
	if (!base || !target || base <= 0 || target <= 0) return 1;
	return target / base;
}

export function displayAmount(quantity: Quantity | null, factor: number, system: UnitSystem): string | null {
	const scaled = scaleQuantity(quantity, factor);
	if (!scaled) return null;
	const formatted = formatQuantity(convertQuantity(scaled, system));
	if (!formatted) return null;
	return formatted.unit ? `${formatted.amount} ${formatted.unit}` : formatted.amount;
}

export interface IngredientRow {
	key: string;
	name: string;
	amount: string | null;
	notes: string[];
	optional: boolean;
	reference: string | null;
}

/** The ingredient list: hidden ones left out, repeats of one ingredient added up. */
export function ingredientRows(recipe: ParsedRecipe, factor: number, system: UnitSystem): IngredientRow[] {
	const rows = new Map<string, { row: IngredientRow; quantities: Array<Quantity | null> }>();
	for (const ingredient of recipe.ingredients) {
		if (ingredient.hidden || ingredient.isReference) continue;
		const key = `${ingredient.name.toLowerCase()}|${ingredient.reference ?? ''}|${ingredient.optional}`;
		let entry = rows.get(key);
		if (!entry) {
			entry = { row: { key, name: ingredient.name, amount: null, notes: [], optional: ingredient.optional, reference: ingredient.reference }, quantities: [] };
			rows.set(key, entry);
		}
		entry.quantities.push(ingredient.quantity ? convertQuantity(scaleQuantity(ingredient.quantity, factor)!, system) : null);
		if (ingredient.note && !entry.row.notes.includes(ingredient.note)) entry.row.notes.push(ingredient.note);
	}
	return [...rows.values()].map(({ row, quantities }) => {
		// Adding picks the clearest unit, which would turn a single 4 tbsp into ¼ cup.
		const present = quantities.filter((q): q is Quantity => q !== null);
		const amounts = (present.length > 1 ? addQuantities(present) : present)
			.map((q) => displayAmount(q, 1, 'original'))
			.filter((a): a is string => a !== null);
		return { ...row, amount: amounts.length ? amounts.join(' + ') : null };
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
			case 'text':
				return { kind: 'text', text: item.value };
			case 'ingredient': {
				const ingredient = recipe.ingredients[item.index];
				return { kind: 'ingredient', index: item.index, name: ingredient.name, amount: displayAmount(ingredient.quantity, factor, system), note: ingredient.note };
			}
			case 'cookware':
				return { kind: 'cookware', name: recipe.cookware[item.index].name };
			case 'timer': {
				const timer = recipe.timers[item.index];
				const label = displayAmount(timer.quantity, 1, 'original') ?? timer.name ?? 'timer';
				return { kind: 'timer', index: item.index, label, name: timer.name, seconds: timer.seconds };
			}
			// Inline amounts such as oven temperatures don't scale with servings.
			case 'quantity':
				return { kind: 'quantity', text: displayAmount(item.quantity, 1, system)! };
		}
	});
}

export interface NumberedStep {
	section: string | null;
	step: Step;
	notes: string[];
}

/** Every step in order with its section, and the notes written just before it. */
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
				case 'quantity':
					return piece.text;
				case 'ingredient':
					return piece.name;
				case 'cookware':
					return piece.name;
				case 'timer':
					return piece.label;
			}
		})
		.join('');
}
