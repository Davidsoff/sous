import type { SupermarketId } from '../cooklang/supermarket';

export function basketUrl(id: SupermarketId): string {
	return `/shopping/basket/${id}`;
}

export function fillProblem(isOnline: boolean): string | null {
	return isOnline ? null : 'You’re offline. Reconnect to fill a basket.';
}
