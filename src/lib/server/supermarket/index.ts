import { parseHouseholdSettings } from '../../cooklang/household';
import {
	isSupermarketId,
	SUPERMARKETS,
	type BasketReview,
	type PicnicStatus,
	type SupermarketChoice,
	type SupermarketId
} from '../../cooklang/supermarket';
import type { Author } from '../git';
import { changeHouseholdSettings, readHouseholdSettings } from '../services/household';
import { shoppingView } from '../shopping';
import { StoreError, type RecipeStore } from '../store';
import { ADAPTERS } from './adapters';
import type { PicnicConnection } from './picnic-connection';
import { reviewItems } from './review';

export { openPicnicConnection, type PicnicConnection } from './picnic-connection';

export async function supermarketChoices(store: RecipeStore): Promise<SupermarketChoice[]> {
	const { settings } = await readHouseholdSettings(store);
	return SUPERMARKETS.map((id) => {
		return {
			id,
			name: ADAPTERS[id].name,
			on: settings.supermarkets.includes(id),
			hasReview: ADAPTERS[id].hasReview
		};
	});
}

export async function setSupermarket(store: RecipeStore, author: Author, id: SupermarketId, isOn: boolean): Promise<void> {
	await changeHouseholdSettings(
		store,
		author,
		(current) => {
			const turnedOn = new Set(parseHouseholdSettings(current).supermarkets);
			if (isOn) turnedOn.add(id);
			else turnedOn.delete(id);
			return { supermarkets: [...turnedOn] };
		},
		`Turn ${isOn ? 'on' : 'off'} ${ADAPTERS[id].name}`
	);
}

// Each operation for one supermarket starts here, so Sous sends nothing to a supermarket that is off.
async function requireOn(store: RecipeStore, id: string): Promise<SupermarketId> {
	if (!isSupermarketId(id)) throw new StoreError(`Sous has no supermarket "${id}"`, 404);
	const { settings, error } = await readHouseholdSettings(store);
	if (!settings.supermarkets.includes(id)) throw new StoreError(error ?? `${ADAPTERS[id].name} is off. Turn it on in Settings.`, 409);
	return id;
}

export async function basketReview(store: RecipeStore, supermarket: string): Promise<BasketReview> {
	const id = await requireOn(store, supermarket);
	if (!ADAPTERS[id].hasReview) throw new StoreError(`Sous cannot fill a basket at ${ADAPTERS[id].name} yet`, 409);
	return { supermarket: { id, name: ADAPTERS[id].name }, items: reviewItems(await shoppingView(store)) };
}

export function picnicStatus(picnic: PicnicConnection): PicnicStatus {
	return picnic.status();
}

export async function connectPicnic(store: RecipeStore, picnic: PicnicConnection, email: string, password: string): Promise<void> {
	await requireOn(store, 'picnic');
	await picnic.connect(email, password);
}

export async function confirmPicnicCode(store: RecipeStore, picnic: PicnicConnection, code: string): Promise<void> {
	await requireOn(store, 'picnic');
	await picnic.confirmCode(code);
}

// Works also while Picnic is off, so that a user can always delete the session key.
export async function disconnectPicnic(picnic: PicnicConnection): Promise<void> {
	await picnic.disconnect();
}
