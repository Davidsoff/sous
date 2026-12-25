import { parseHouseholdSettings } from '../../cooklang/household';
import { isSupermarketId, SUPERMARKETS, type BasketReview, type SupermarketChoice, type SupermarketId } from '../../cooklang/supermarket';
import type { Author } from '../git';
import { changeHouseholdSettings, readHouseholdSettings } from '../services/household';
import { shoppingView } from '../shopping';
import { StoreError, type RecipeStore } from '../store';
import { ADAPTERS } from './adapters';
import { reviewItems } from './review';

export async function supermarketChoices(store: RecipeStore): Promise<SupermarketChoice[]> {
	const { settings } = await readHouseholdSettings(store);
	return SUPERMARKETS.map((id) => ({ id, name: ADAPTERS[id].name, on: settings.supermarkets.includes(id) }));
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
	return { supermarket: { id, name: ADAPTERS[id].name }, items: reviewItems(await shoppingView(store)) };
}
