import { spokenMealCorrection } from './assistant-meal-correction';
import { type AssistantMealDraft } from './assistant-health-actions';
import { mealReply, mealSuggestionQuestion } from './assistant-meal-dialogue';
import { resolveAssistantMealLibrary } from './assistant-meal-library';

export async function reviewMeal(db:D1Database,draft:AssistantMealDraft,answer:string,reply?:string) {
 const {suggestion:previous,quantityQuestion:_pending,...mealDraft}=draft;
 const response=(answer:string, next:AssistantMealDraft=mealDraft)=>({state:'done' as const,mealDraft:next,sources:[],answer});
 const choice=reply && mealReply(reply,draft);
 const inline=reply?null:spokenMealCorrection(mealDraft.notes);
 if(inline)mealDraft.notes=inline.notes;
 const pending=choice && choice.kind==='quantityClarify'?choice:inline?.pending;
 if(pending?.options && pending.question){
  const list=pending.options.map((name,i)=>(i+1)+'．'+name).join('，');
  return response('要把哪种食物改成'+pending.amount+'？'+list+'。回复名称或序号，也可以说「不改了」。',{...mealDraft,quantityQuestion:pending.question});
 }
 if(choice && choice.kind==='quantityCancel')answer='已保留原用量，请核对草稿。';
 if(inline?.clarify)return response('请告诉我要改的食物和最终用量，例如「把腌鸡腿改成15克」。');
 if(choice && choice.kind==='quantityClarify')return response('请说清要改哪种食物，例如「把腌鸡腿改成15克」。草稿保留了原用量。',mealDraft);
 if(choice && choice.kind==='quantity')mealDraft.notes=choice.notes;
 if(choice && choice.kind==='slot')mealDraft.title=choice.slot;
 if(!mealDraft.notes)return response(answer);
 if(choice && choice.kind==='original')mealDraft.keepOriginal=true;
 if(mealDraft.keepOriginal)return response(mealDraft.title?'已保留原来的食物描述，请核对后保存。':'已保留原来的食物描述。这是哪一餐？');
 let remembered='';
 let {suggestion}=await resolveAssistantMealLibrary(db,mealDraft.notes,mealDraft.id);
 if(choice && choice.kind==='select') {
  const selected=suggestion?.options.find(item=>item.foodId===choice.option.foodId && item.name===choice.option.name);
  if(previous && suggestion && selected && previous.offset===suggestion.offset && previous.text===suggestion.text){
   const {offset,text}=suggestion;
   const notes=mealDraft.notes.slice(0,offset)+selected.replacement+mealDraft.notes.slice(offset+text.length);
   if(notes.length>1500)return response('替换后的描述过长，请缩短餐食内容后重试。');
   if(choice.remember) {
    const saved=await db.prepare('INSERT INTO assistant_food_aliases(alias,food_id) SELECT ?,id FROM favorite_foods WHERE id=? AND json_extract(food,\'$.name\')=? ON CONFLICT(alias) DO UPDATE SET food_id=excluded.food_id')
     .bind(suggestion.term,selected.foodId,selected.name).run();
    if(saved.meta.changes) remembered='已记住，以后「'+suggestion.term+'」按「'+selected.name+'」匹配。';
   }
   mealDraft.notes=notes;
   suggestion=(await resolveAssistantMealLibrary(db,notes,mealDraft.id)).suggestion;
  } else if(!suggestion)return response('食物库已更新，请重新核对这餐的食物和用量。');
 }
 if(suggestion)return response(remembered+mealSuggestionQuestion(suggestion),{...mealDraft,suggestion});
 return response(remembered+(mealDraft.title?answer:'这是早餐、午餐、晚餐还是加餐？'));
}
