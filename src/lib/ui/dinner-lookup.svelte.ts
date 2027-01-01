import { api, errorMessage } from './api';
import { dinnerNote } from './plan';
import { isoWeek, weekdayName } from '../cooklang/calendar';
import { defined } from '../cooklang/defined';

interface DinnerWeek {
	days: { date: string; dinner: { servings: number | null } }[];
	problem: string | null;
}

interface DinnerAnswer {
	servings: number | null;
	problem: string | null;
}

interface DinnerLookup {
	readonly isWaiting: boolean;
	// The dinner servings of the date. Null if the day has none, or if Sous does not know them.
	readonly servings: number | null;
	readonly problem: { title: string; message: string } | null;
	// What a dialog says when a dish with these servings goes into that dinner.
	note: (servings: number | null, recipeServings: number | null) => string | null;
}

async function readDinner(date: string): Promise<DinnerAnswer> {
	try {
		const { days, problem } = await api<DinnerWeek>(`/api/plan/${isoWeek(date)}`);
		return { servings: defined(days.find((day) => day.date === date)).dinner.servings, problem };
	} catch (error) {
		return { servings: null, problem: errorMessage(error) };
	}
}

// Asks the server for the dinner servings of a date in any week. `date` gives null if the dialog does not need them.
export function createDinnerLookup(date: () => string | null): DinnerLookup {
	const chosen = $derived(date());
	// Null while Sous waits for the answer for `chosen`.
	let answer = $state.raw<DinnerAnswer | null>(null);

	$effect(() => {
		const day = chosen;
		let isCurrent = true;
		const load = async () => {
			if (day === null) return;
			const read = await readDinner(day);
			// An answer for an earlier choice says nothing about the date that the dialog shows now.
			if (isCurrent) answer = read;
		};
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- readDinner() returns its errors, and the dialog shows them
		void load();
		return () => {
			isCurrent = false;
			answer = null;
		};
	});

	return {
		get isWaiting() {
			return chosen !== null && answer === null;
		},
		get servings() {
			return answer?.servings ?? null;
		},
		get problem() {
			const message = answer?.problem ?? null;
			const hasNoProblem = chosen === null || message === null;
			return hasNoProblem ? null : { title: `Couldn’t read the dinner servings on ${weekdayName(chosen)}`, message };
		},
		note(servings, recipeServings) {
			if (chosen === null) return null;
			const day = weekdayName(chosen);
			if (answer === null) return `Sous looks up the dinner servings on ${day}…`;
			if (answer.problem !== null) return `If dinner on ${day} already has a number of servings, Sous uses that number.`;
			return dinnerNote(day, answer.servings, servings, recipeServings);
		}
	};
}
