import { render } from '@testing-library/svelte';
import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import { shoppingItem } from '../../../../test/fixtures/shopping-item';
import ReviewItem from './ReviewItem.svelte';

const agent = createAgent({ allow: () => true });

test('an agent selects an item that has no notes', async () => {
	const onToggle = vi.fn();
	const item = shoppingItem('Salt');
	render(ReviewItem, { item, selected: false, onToggle });
	expect(agent.snapshot().map((entry) => [entry.component, entry.label, entry.row])).toEqual([['checkbox', 'Salt', undefined]]);
	const result = await agent.act({ steps: [{ ref: 'Salt', action: 'setChecked', args: [true] }] });
	expect(result.ok, result.error?.message).toBe(true);
	expect(onToggle).toHaveBeenCalledTimes(1);
});
