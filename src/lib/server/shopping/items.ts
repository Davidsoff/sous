import { matchAisle, normalizeName, type AisleIndex, type AisleMatch } from '../../cooklang/aisle';
import type { Need } from './needs';

// The needs that one shopping item merges: every need whose name is the common name or a synonym of it.
export interface MergedItem {
	key: string;
	name: string;
	match: AisleMatch | null;
	// The key first, then each normalized need name once.
	names: string[];
	needs: Need[];
}

export function mergeNeeds(needs: Need[], aisle: AisleIndex): MergedItem[] {
	const items = new Map<string, MergedItem>();
	for (const need of needs) {
		const match = matchAisle(aisle, need.name);
		const key = normalizeName(match ? match.commonName : need.name);
		const item = items.get(key) ?? { key, name: match ? match.commonName : need.name.trim(), match, names: [key], needs: [] };
		items.set(key, item);
		const name = normalizeName(need.name);
		if (!item.names.includes(name)) item.names.push(name);
		item.needs.push(need);
	}
	return items.values().toArray();
}

// A shopping item is checked when the last check-off under any of its names is.
export function isChecked(item: MergedItem, checked: Map<string, boolean>): boolean {
	return item.names.some((name) => checked.get(name) === true);
}
