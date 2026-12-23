// PROTOTYPE (sous-69f)
import type { WeekView } from '../server/services/plan';

export const VARIANTS = { A: 'Photo shelf', B: 'Week rail', C: 'Label wall' } as const;
export type Variant = keyof typeof VARIANTS;

export interface Proto {
	variant: Variant;
	week: WeekView;
	today: string;
}
