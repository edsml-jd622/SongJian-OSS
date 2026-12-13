import { moduleInfo, type ModuleDraft } from './assistant-module-actions';
import type { MealPortionDraft } from './assistant-meal-portion';
import type { AssistantScheduleDraft } from './assistant-schedule';
import type { AssistantMealDraft } from './assistant-health-actions';
import type { AssistantExpenseDraft } from './assistant-expense';
import type { FinanceEntryInput } from './finance';
import type { ScheduleInput } from './life-organizer';

export type SavedCardState={restored:boolean;selection?:string;writeId?:string;undoId?:string;timing?:ScheduleInput;mealId?:string;queued?:boolean;date?:string;expense?:FinanceEntryInput;moduleReceipt?:{location:string;undo:boolean;expiresAt?:number}};
type SavedTurn={id:string;question:string;answer:string;context:string;expenseDraft?:AssistantExpenseDraft;moduleDraft?:ModuleDraft;mealPortionDraft?:MealPortionDraft;scheduleDraft?:AssistantScheduleDraft;mealDraft?:AssistantMealDraft;savedCard:SavedCardState};
const key=(scope:string)=>'songjian.assistant.saved-edits.'+scope;
export function savedCards(scope:string):SavedTurn[]{
 try{
  const rows=JSON.parse(sessionStorage.getItem(key(scope))??'[]');
  if(!Array.isArray(rows))return [];
  return rows.filter(row=>{
   if(typeof row?.id!=='string'||typeof row.savedCard?.restored!=='boolean')return false;
   if(row.moduleDraft){
    const location=row.savedCard.moduleReceipt?.location;
    return row.moduleDraft.id===row.id && Object.hasOwn(moduleInfo,row.moduleDraft.action?.kind)
     && typeof location==='string' && (location==='/space'||location.startsWith('/space?'));
   }
   return (row.expenseDraft?.before && row.savedCard.expense?.kind==='expense' && typeof row.savedCard.undoId==='string')||row.scheduleDraft?.before||row.mealDraft?.appendTargets||row.mealPortionDraft?.choices?.length;
  });
 }catch{return [];}
}
export function rememberCard(scope:string,row:SavedTurn){
 const turns=[...savedCards(scope).filter(old=>old.id!==row.id),row].slice(-30);
 while(turns.length){
  try{sessionStorage.setItem(key(scope),JSON.stringify(turns));return;}
  catch(cause){if(!(cause instanceof DOMException)||cause.name!=='QuotaExceededError')return;turns.shift();}
 }
}
export type SavedCardProps={initial?:SavedCardState;onReceipt?:(state:SavedCardState)=>void};
