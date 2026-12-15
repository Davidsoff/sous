import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import ConfirmDialog from './ConfirmDialog.svelte';
import { createConfirmDialog, type ConfirmQuestion } from './confirm-dialog.svelte';

const question: ConfirmQuestion = {
	title: 'Delete Pancakes?',
	description: 'The recipe and its photo are removed.',
	confirmLabel: 'Delete forever',
	cancelLabel: 'Keep it',
	agentConfirm: 'Deletes the recipe Pancakes'
};

function show() {
	const ask = createConfirmDialog();
	render(ConfirmDialog, { ask });
	return ask;
}

test('renders nothing until asked', () => {
	show();
	expect(screen.queryByRole('alertdialog')).toBeNull();
	expect(screen.queryByRole('button')).toBeNull();
});

test('asks the question and marks only the confirm button for agents', async () => {
	const user = userEvent.setup();
	const ask = show();
	const answer = ask(question);
	const dialog = within(await screen.findByRole('alertdialog', { name: 'Delete Pancakes?' }));
	expect(dialog.getByText('The recipe and its photo are removed.')).toBeTruthy();
	const buttons = dialog.getAllByRole('button');
	expect(buttons.map((button) => button.textContent.trim())).toEqual(['Keep it', 'Delete forever']);
	expect(buttons.at(0)?.dataset).not.toHaveProperty('agentConfirm');
	expect(buttons.at(1)?.dataset.agentConfirm).toBe('Deletes the recipe Pancakes');
	expect(buttons.at(1)?.dataset.variant).toBe('destructive');
	await user.keyboard('{Escape}');
	expect(await answer).toBe(false);
});

test('resolves true when confirmed', async () => {
	const user = userEvent.setup();
	const ask = show();
	const answer = ask(question);
	await user.click(await screen.findByRole('button', { name: 'Delete forever' }));
	expect(await answer).toBe(true);
	await waitFor(() => {
		expect(screen.queryByRole('alertdialog')).toBeNull();
	});
});

test('resolves false when cancelled or dismissed with Escape', async () => {
	const user = userEvent.setup();
	const ask = show();
	const cancelled = ask(question);
	await user.click(await screen.findByRole('button', { name: 'Keep it' }));
	expect(await cancelled).toBe(false);
	await waitFor(() => {
		expect(screen.queryByRole('alertdialog')).toBeNull();
	});

	const escaped = ask(question);
	await screen.findByRole('alertdialog');
	await user.keyboard('{Escape}');
	expect(await escaped).toBe(false);
});

test('defaults the cancel button to Cancel and leaves out a missing description', async () => {
	const user = userEvent.setup();
	const ask = show();
	const answer = ask({ title: 'Clear the list?', confirmLabel: 'Clear everything', agentConfirm: 'Clears the list' });
	const element = await screen.findByRole('alertdialog', { name: 'Clear the list?' });
	expect(element.getAttribute('aria-describedby')).toBeNull();
	await user.click(within(element).getByRole('button', { name: 'Cancel' }));
	expect(await answer).toBe(false);
});
