import { z } from 'zod';
import { assistantMealDraft, type AssistantMealDraft } from './assistant-health-actions';

const checkpoint=z.object({mealDraft:assistantMealDraft,question:z.string().max(1500),answer:z.string().max(2500),expires:z.number()});
const storageKey=(scope:string)=>'songjian.assistant.pending-meal.'+scope;

export function readMealCheckpoint(scope:string) {
 try {
  const raw=sessionStorage.getItem(storageKey(scope));
  if(!raw)return null;
  const value=checkpoint.safeParse(JSON.parse(raw));
  if(value.success && value.data.expires>Date.now())return value.data;
  sessionStorage.removeItem(storageKey(scope));
 } catch { /* Storage can be disabled in private browsing. */ }
 return null;
}
export function saveMealCheckpoint(scope:string,mealDraft:AssistantMealDraft,question:string,answer:string) {
 try {
  sessionStorage.setItem(storageKey(scope),JSON.stringify({mealDraft,question,answer,expires:Date.now()+86400000}));
 } catch { /* The open conversation remains available. */ }
}
export function clearMealCheckpoint(scope:string,id:string) {
 try {
  if(readMealCheckpoint(scope)?.mealDraft.id===id)sessionStorage.removeItem(storageKey(scope));
 } catch { /* Storage is optional. */ }
}
