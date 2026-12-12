import { createConfirm } from '@ui-sdk/svelte/alert-dialog';

export interface ConfirmQuestion {
	title: string;
	description?: string;
	confirmLabel: string;
	cancelLabel?: string;
	agentConfirm: string;
}

export function createConfirmDialog() {
	return createConfirm<ConfirmQuestion>();
}

export type ConfirmDialogAsk = ReturnType<typeof createConfirmDialog>;
