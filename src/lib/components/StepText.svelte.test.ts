import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import type { StepPiece } from '../ui/recipe-view';
import StepText from './StepText.svelte';

const pieces: StepPiece[] = [
	{ kind: 'text', text: 'Heat the ' },
	{ kind: 'cookware', name: 'oven' },
	{ kind: 'text', text: ' to ' },
	{ kind: 'quantity', text: '220 °C' },
	{ kind: 'text', text: ', add ' },
	{ kind: 'ingredient', index: 0, name: 'butter', amount: '50 g', note: null },
	{ kind: 'text', text: ' and ' },
	{ kind: 'ingredient', index: 1, name: 'salt', amount: null, note: null },
	{ kind: 'text', text: ', bake ' },
	{ kind: 'timer', index: 0, label: '20 min', name: null, seconds: 1200 },
	{ kind: 'text', text: '.' }
];

describe('StepText', () => {
	it('reads as one sentence with inline temperatures, amounts and timers', () => {
		const { container } = render(StepText, { pieces });
		expect(container.textContent).toBe('Heat the oven to 220 °C, add butter (50 g) and salt, bake 20 min.');
		expect(container.querySelector('.quantity')?.textContent).toBe('220 °C');
		expect(container.querySelector('.cookware')?.textContent).toBe('oven');
		expect([...container.querySelectorAll('[data-ingredient]')].map((element) => element.textContent)).toEqual(['butter (50 g)', 'salt']);
		expect(container.querySelector('[data-timer]')?.textContent).toBe('20 min');
		expect(container.querySelector(':scope [data-timer] [data-icon="timer"]')).toBeTruthy();
	});

	it('renders timers through the timer snippet when given', () => {
		const timer = createRawSnippet((piece: () => Extract<StepPiece, { kind: 'timer' }>) => {
			return {
				render: () => `<span data-custom>${piece().label}</span>`
			};
		});
		const { container } = render(StepText, { pieces, timer });
		expect(container.querySelector('[data-timer]')).toBeNull();
		expect(container.querySelector('[data-custom]')?.textContent).toBe('20 min');
		expect(container.querySelector('.quantity')?.textContent).toBe('220 °C');
	});
});
