import { mealQuantityReply } from './assistant-meal-correction';
import { mealSlots, type AssistantMealDraft, type MealSuggestion } from './assistant-health-actions';

export function mealReply(question:string,draft:AssistantMealDraft) {
 const correction=mealQuantityReply(question,draft.notes);
 if(correction)return correction;
 if(draft.quantityQuestion){
  if(/^(?:取消改量|保留原用量|不改了)[。！!]*$/.test(question.trim()))return {kind:'quantityCancel' as const};
  const selection=mealQuantityReply(draft.quantityQuestion,draft.notes,question);
  if(selection)return selection;
 }
 const normalized=question.normalize('NFKC').trim().replace(/[。！!]+$/,'').trim();
 const remember=/(?:以后都用这个|以后按这个记|记住这个叫法)$/.test(normalized);
 const text=remember ? normalized.replace(/[,，\s]*(?:以后都用这个|以后按这个记|记住这个叫法)$/,'').trim()||'就这个' : normalized;
 const slot=mealSlots.find(slot=>text===slot || text==='记到'+slot || text==='算'+slot);
 if(slot && !draft.title) return {kind:'slot' as const,slot};
 const prompt=draft.suggestion;
 if(!prompt)return null;
 if(/^(?:都不是|不是|都不用|按原名|用原名|保留原名)$/.test(text))return {kind:'original' as const};
 const name=text.replace(/^(?:我选|就用|选|用|是)\s*/,'').replace(/^「|」$/g,'');
 const ordinal=/^(?:选)?第?([一二两三四五1-5])(?:个|项)?$/.exec(text)?.[1];
 const index=ordinal ? Number(ordinal)||'一二三四五'.indexOf(ordinal.replace('两','二'))+1
  : /^(?:是|是的|对|对的|就是这个|就这个|用这个)$/.test(text) && prompt.options.length===1 ? 1 : 0;
 const option=index ? prompt.options[index-1] : prompt.options.find(item=>item.name.normalize('NFKC')===name);
 if(option)return {kind:'select' as const,option,remember};
 if(/^(?:是|是的|对|就这个|用这个|第[一二三四五六七八九\d]+个)$/.test(text))return {kind:'repeat' as const};
 return null;
}

export function mealSuggestionQuestion(suggestion:MealSuggestion) {
 const {text,options}=suggestion;
 if(options.length===1)return '你说的「'+text+'」是个人食物库里的「'+options[0].name+'」吗？可以说「是」「以后都用这个」或「按原名」。';
 return '「'+text+'」可能对应个人食物库里的哪一项？'+options.map((item,i)=>(i+1)+'．'+item.name).join('，')+'。可以回复序号、名称或「按原名」。';
}
