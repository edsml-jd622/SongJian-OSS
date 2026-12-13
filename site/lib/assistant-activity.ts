import type { NutritionGoals } from './meal-diary';

export type AssistantActivity =
 | { kind:'travel'; id:string; tripId:string; title:string; dayTitle:string; date:string|null; createdAt:number; undone:boolean; undoable:boolean; calendarCount:number; details:string[] }
 | { kind:'nutrition'; id:string; createdAt:number; undone:boolean; undoable:boolean; before:NutritionGoals|null; after:NutritionGoals; expected:string };

export type TravelCalendarOption = {
 index:number; title:string; date:string; start:string; end:string;
 previous?:{title:string;date:string;start:string;end:string};
};
