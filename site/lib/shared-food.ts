import type { FoodPortionPreference, MealPreset } from './food-editing';
import type { LibraryFood, MealEntry } from './meal-composition';

export const sharedFoodApi = '/api/shared-food-libraries';
export const maxSharedCoverBytes = 96 * 1024;
export type SharedCover = { id: string; revision: string; hasCover?: boolean };
export function sharedCoverUrl(library: string, item: SharedCover) {
 return item.hasCover ? sharedFoodApi + '?library=' + library + '&cover=' + item.id + '&v=' + item.revision : undefined;
}
export type SharedFoodGroup = { id: string; name: string; role: 'owner' | 'member' | 'pending' | 'rejected' | 'removed'; pending: number };
export type SharedFoodMember = { email: string; requestId: string; status: 'pending' | 'approved' };
export type SharedFoodCatalog = {
 group: SharedFoodGroup;
 inviteCode?: string;
 members: SharedFoodMember[];
 foods: (LibraryFood & SharedCover & { removable: boolean })[];
 presets: (MealPreset & SharedCover & { removable: boolean })[];
 portions: FoodPortionPreference[];
};

export function sharedPortion(portions: FoodPortionPreference[], id: string, unit: string, fallback: number) {
 return portions.find(portion => portion.foodId === id && portion.unit === unit)?.quantity ?? fallback;
}

export function sharedPresetEntries(preset: MealPreset, portions: FoodPortionPreference[]): MealEntry[] {
 return preset.entries.map(entry => ({
  ...entry,
  foodId: null,
  quantity: sharedPortion(portions, entry.id, entry.food.basis.unit, entry.quantity),
 }));
}
