import type { WeekView } from '#lib/server/services/plan.ts';
import type { PlanRecipe } from '#lib/ui/plan.ts';
import { layoutData } from '../../test-layout-data';
import type { PageProps } from './$types';

const servings = (n: number) => ({ value: { kind: 'number' as const, value: n }, unit: 'servings', scalable: true });

const recipes: PlanRecipe[] = [
	{
		path: 'Mains/Pasta',
		title: 'Pasta',
		folder: 'Mains',
		image: '/images/Mains/Pasta.jpg',
		servings: 2,
		tags: ['quick'],
		ingredients: ['spaghetti']
	},
	{ path: 'Soup', title: 'Tomato soup', folder: '', image: null, servings: 4, tags: ['vegetarian'], ingredients: ['tomato'] },
	{ path: 'Bread', title: 'Bread', folder: '', image: null, servings: null, tags: [], ingredients: ['flour'] }
];

const days: [date: string, name: string][] = [
	['2026-11-30', 'Monday'],
	['2026-12-01', 'Tuesday'],
	['2026-12-02', 'Wednesday'],
	['2026-12-03', 'Thursday'],
	['2026-12-04', 'Friday'],
	['2026-12-05', 'Saturday'],
	['2026-12-06', 'Sunday']
];

export function weekView(overrides: Partial<WeekView> = {}): WeekView {
	return {
		week: '2026-W49',
		file: 'Plans/2026-W49.menu',
		exists: true,
		problem: null,
		previous: '2026-W48',
		next: '2026-W50',
		dinnerServings: 4,
		days: days
			.map(([date, name]) => {
				return {
					date,
					name,
					meals: [],
					dinner: date === '2026-12-04' ? { servings: 6, changed: true } : { servings: 4, changed: false }
				};
			})
			.map((day) => {
				return day.date === '2026-12-01'
					? {
							...day,
							meals: [
								{
									label: 'Dinner',
									entries: [
										{
											ref: '2026-12-01.pasta',
											kind: 'recipe',
											path: 'Mains/Pasta',
											name: 'Pasta',
											title: 'Pasta',
											image: null,
											quantity: servings(4),
											amountText: '4 servings',
											cookServings: 4,
											found: true
										},
										{
											ref: '2026-12-01.gone',
											kind: 'recipe',
											path: 'Gone',
											name: 'Gone',
											title: 'Gone',
											image: null,
											quantity: null,
											amountText: '',
											cookServings: null,
											found: false
										}
									]
								},
								{
									label: null,
									entries: [
										{
											ref: '2026-12-01.bread',
											kind: 'ingredient',
											path: null,
											name: 'Bread',
											title: 'Bread',
											image: null,
											quantity: null,
											amountText: '',
											cookServings: null,
											found: true
										}
									]
								}
							]
						}
					: day;
			}),
		other: [
			{
				name: 'Feast day',
				date: null,
				meals: [
					{
						label: 'Brunch',
						entries: [
							{
								kind: 'recipe',
								path: 'Soup',
								name: 'Soup',
								title: 'Tomato soup',
								image: null,
								quantity: null,
								amountText: '4 servings',
								cookServings: null,
								found: true
							}
						]
					}
				]
			}
		],
		...overrides
	};
}

function pageData(view: WeekView = weekView()): PageProps['data'] {
	return {
		...layoutData({ today: '2026-12-02' }),
		view,
		recipes
	};
}

export function pageProps(view: WeekView = weekView()): PageProps {
	return { data: pageData(view), params: { week: view.week }, form: undefined };
}
