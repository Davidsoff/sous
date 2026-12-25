import type { SupermarketId } from '../../cooklang/supermarket';
import type { SupermarketAdapter } from './adapter';
import { albertHeijn } from './albert-heijn';
import { picnic } from './picnic';

export const ADAPTERS: Readonly<Record<SupermarketId, SupermarketAdapter>> = { 'albert-heijn': albertHeijn, picnic };
