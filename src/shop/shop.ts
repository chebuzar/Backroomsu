import type { SaveData } from '../save/save';
import { SKINS, getSkin } from './skins';

export type PurchaseResult = 'ok' | 'owned' | 'insufficient' | 'unknown';

export function canAfford(save: SaveData, skinId: string): boolean {
  const skin = SKINS.find((s) => s.id === skinId);
  return !!skin && save.crystals >= skin.price;
}

/** Buys a skin (deducting crystals) and equips it. Pure: mutates only the given save object. */
export function buySkin(save: SaveData, skinId: string): PurchaseResult {
  const skin = SKINS.find((s) => s.id === skinId);
  if (!skin) return 'unknown';
  if (save.ownedSkins.includes(skinId)) return 'owned';
  if (save.crystals < skin.price) return 'insufficient';
  save.crystals -= skin.price;
  save.ownedSkins.push(skinId);
  save.selectedSkin = skinId;
  return 'ok';
}

export function equipSkin(save: SaveData, skinId: string): boolean {
  if (!save.ownedSkins.includes(skinId)) return false;
  save.selectedSkin = getSkin(skinId).id;
  return true;
}

export const totalSkinCost = (): number => SKINS.reduce((s, k) => s + k.price, 0);
