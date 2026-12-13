import { relatedFoodName } from './assistant-food-names';
import { editPersonalFood } from './assistant-food-unit-edit';
import { foodRevision } from './meal-composition';
import { financeStates } from './finance';
import { moduleDraftOutput, type ModuleDraft, type ModuleKind } from './assistant-module-actions';
import { reviewRecordEdit } from './assistant-record-edit';
import { expansionAction, reviewExpansion } from './assistant-expansion-server';

export async function moduleEvidence(db: D1Database, kind: ModuleKind) {
 if (kind === 'journalAppend') {
  const rows = await db.prepare('SELECT title,date FROM journal_entries ORDER BY date DESC LIMIT 35').all();
  return { journals: rows.results };
 }
 if (kind === 'taskDone') {
  const rows = await db.prepare("SELECT json_extract(payload,'$.title') AS title,local_date AS date FROM schedule_entries WHERE kind='task' AND repeats='none' AND json_extract(payload,'$.done')=0 ORDER BY local_date DESC LIMIT 35").all();
  return { tasks: rows.results };
 }
 if (kind === 'subscriptionState') {
  const rows = await db.prepare('SELECT name,state FROM finance_subscriptions ORDER BY name LIMIT 100').all();
  return { subscriptions: rows.results };
 }
 if (kind !== 'petEvent') return {};
 const rows = await db.prepare("SELECT json_extract(payload,'$.name') AS name FROM pet_profiles ORDER BY created_at,id LIMIT 100").all<{ name: string }>();
 return { pets: rows.results.map(row => row.name) };
}

function similarSubscription(input:string,name:string){
 const normalize=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 const a=normalize(input),b=normalize(name);
 if(a===b)return true;
 const [short,long]=a.length<=b.length?[a,b]:[b,a];
 if(short.length<4||long.length-short.length>1)return false;
 let i=0;
 while(i<short.length&&short[i]===long[i])i++;
 return short.slice(i+(short.length===long.length?1:0))===long.slice(i+1);
}

export async function parseModuleDraft(db: D1Database, id: string, kind: ModuleKind, answer: string) {
 const clean = answer.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
 const { message, action } = moduleDraftOutput.parse(JSON.parse(clean));
 if (!action) return { answer: message, moduleNeedsDetails: true as const };
 if (action.kind !== kind) throw Error('操作类型和请求不一致。');
 const draft: ModuleDraft = { id, action };
 if(action.kind==='subscriptionEdit'||action.kind==='subscriptionPayment'){
  const {results}=await db.prepare('SELECT name,state FROM finance_subscriptions ORDER BY name').all<{name:string;state:string}>();
  const exact=results.filter(row=>row.name.trim().toLowerCase()===action.name.toLowerCase());
  const paying=action.kind==='subscriptionPayment';
  if(!exact.length){
   const names=[...new Set(results.filter(row=>(!paying||row.state==='active')&&similarSubscription(action.name,row.name)).map(row=>row.name))];
   if(names.length!==1)return {answer:names.length?'有多个相近的订阅，请回复完整名称。\n'+names.slice(0,6).join('、'):'当前空间找不到「'+action.name+'」'+(paying?'对应的有效订阅':'这条订阅')+'，请核对订阅名称。',moduleNeedsDetails:true as const};
   draft.requestedSubscription=action.name;
   action.name=names[0];
  }else if(paying&&!exact.some(row=>row.state==='active')){
   return {answer:'「'+action.name+'」当前未启用，请先核对订阅状态。',moduleNeedsDetails:true as const};
  }
 }
 if (expansionAction(action)) {
  const result = await reviewExpansion(db,id,action);
  if ('answer' in result) return result;
  draft.recordEditTarget = result.recordEditTarget;
 }
 if (action.kind === 'financeEntryEdit' || action.kind === 'subscriptionEdit' || action.kind === 'mediaEdit' || action.kind === 'petEventDone') {
  const result = await reviewRecordEdit(db, action);
  if ('answer' in result) return result;
  draft.recordEditTarget = result.recordEditTarget;
 }
 if (action.kind === 'journalAppend' || action.kind === 'taskDone' || action.kind === 'subscriptionState') {
  const matches = await (action.kind === 'journalAppend'
   ? db.prepare('SELECT id,revision,date AS description FROM journal_entries WHERE lower(trim(title))=lower(?) AND (? IS NULL OR date=?) LIMIT 2')
     .bind(action.title, action.date, action.date)
   : action.kind === 'taskDone'
    ? db.prepare("SELECT id,revision,local_date AS description FROM schedule_entries WHERE kind='task' AND repeats='none' AND json_extract(payload,'$.done')=0 AND lower(trim(json_extract(payload,'$.title')))=lower(?) AND (? IS NULL OR local_date=?) LIMIT 2")
      .bind(action.title, action.date, action.date)
    : db.prepare('SELECT id,revision,state AS description FROM finance_subscriptions WHERE lower(trim(name))=lower(?) LIMIT 2').bind(action.name)
  ).all<{ id: string; revision: number; description: string }>();
  if (matches.results.length !== 1) return {
   answer: matches.results.length ? '有多条同名记录，请告诉我完整名称，或适用时补充记录日期。' : '未找到符合条件的记录，请告诉我模块里显示的完整名称。',
   moduleNeedsDetails: true as const,
  };
  draft.target = matches.results[0];
  if (action.kind === 'subscriptionState') {
   draft.target.description = financeStates[draft.target.description as keyof typeof financeStates];
  }
 }
 if(action.kind==='foodUnit'||action.kind==='foodNutrition'){
  const tag=/〔([0-9a-f]{8}|[0-9a-f-]{36})〕$/.exec(action.name);
  const name=tag?action.name.slice(0,tag.index):action.name;
  const {results}=await db.prepare("SELECT id,food FROM favorite_foods WHERE lower(trim(json_extract(food,'$.name')))=lower(?) AND (? IS NULL OR substr(id,1,length(?))=?) ORDER BY id").bind(name,tag?.[1]??null,tag?.[1]??null,tag?.[1]??null).all<{id:string;food:string}>();
  if(results.length!==1){
   const key=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
   const candidates=results.length?results:(await db.prepare('SELECT id,food FROM favorite_foods ORDER BY id').all<{id:string;food:string}>()).results.filter(row=>{
    const saved=key(JSON.parse(row.food).name),requested=key(name);
    return relatedFoodName(requested,saved)||(requested.length>=2&&saved.includes(requested));
   });
   const options=candidates.slice(0,10).map((row,index)=>{
    const food=JSON.parse(row.food);
    const short=row.id.slice(0,8);
    const code=candidates.some(other=>other.id!==row.id&&other.id.startsWith(short))?row.id:short;
    const label=food.name+'〔'+code+'〕';
    const description=food.basis?'每 '+food.basis.amount+' '+food.basis.unit:'每 '+food.estimated_grams+' 克';
    return (index+1)+'．'+label+'（'+description+'，热量 '+(food.nutrition?.calories_kcal??food.calories_kcal??'待填写')+'）';
   });
   return {answer:options.length?'请选择要更正的个人食物，回复序号即可。\n'+options.join('\n'):'没有找到这个个人食物，请告诉我食物库里的完整名称。',moduleNeedsDetails:true as const};
  }
  const row=results[0],updated=editPersonalFood(row.food,action);
  if(!updated.food)return {answer:updated.error,moduleNeedsDetails:true as const};
  action.name=JSON.parse(row.food).name;
  draft.foodTarget={id:row.id,before:await foodRevision(row.food),previous:updated.previous,after:await foodRevision(JSON.stringify(updated.food))};
 }
 if (action.kind === 'petEvent') {
  const matches = await db.prepare("SELECT id,revision FROM pet_profiles WHERE lower(trim(json_extract(payload,'$.name')))=lower(?) LIMIT 2")
   .bind(action.petName).all<{ id: string; revision: number }>();
  if (matches.results.length !== 1) {
   return { moduleNeedsDetails: true as const, answer: matches.results.length ? '有多个同名宠物。请先在宠物页区分档案的名称，再让我添加这条记录。' : '找不到这个名字对应的宠物档案。请告诉我宠物档案上的完整名字。' };
  }
  draft.target = matches.results[0];
 }
 const reviewMessage=draft.requestedSubscription && (action.kind==='subscriptionEdit'||action.kind==='subscriptionPayment')
  ? '你说的「'+draft.requestedSubscription+'」是订阅「'+action.name+'」吗？'
  : '请核对下方草稿，确认后会保存到对应模块。';
 return { answer:reviewMessage, moduleDraft: draft };
}

