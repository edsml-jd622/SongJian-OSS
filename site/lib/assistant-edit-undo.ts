import type { ModuleDraft } from './assistant-module-actions';
import { moduleInfo } from './assistant-module-actions';
import { assistantJson } from './private-assistant-queue';
import { undoAlbumEdit } from './assistant-album-undo';
import { undoScheduleEdits } from './assistant-schedule-undo';
import { undoGymEdit } from './assistant-gym-undo.mjs';
import { restoreAssistantVisit } from './assistant-visit-edit';
import { foodRevision } from './meal-composition';
import { recordRevision, type LifeRecord } from './record';

const tableFields = {
 finance_entries:'name amount currency category account note kind entry_date',
 finance_subscriptions:'name amount currency category account note period due_date anchor_month anchor_day state',
 journal_entries:'title date content plain_text',
 possessions:'data summary',
 pet_profiles:'payload',
 schedule_entries:'local_date kind repeats payload',
 travel_plans:'title payload',
 favorite_foods:'food',
 meal_presets:'value',
 records:'status detail',
} as const;
type Table=keyof typeof tableFields;
const tables:Partial<Record<ModuleDraft['action']['kind'],Table>>={
 financeEntryEdit:'finance_entries',subscriptionEdit:'finance_subscriptions',subscriptionState:'finance_subscriptions',
 journalEdit:'journal_entries',journalAppend:'journal_entries',possessionEdit:'possessions',
 petProfileEdit:'pet_profiles',petEventEdit:'pet_profiles',petEventDone:'pet_profiles',
 scheduleOccurrence:'schedule_entries',taskBatchEdit:'schedule_entries',scheduleEdit:'schedule_entries',taskDone:'schedule_entries',travelPlanOptions:'travel_plans',
 foodUnit:'favorite_foods',foodNutrition:'favorite_foods',mealPresetEdit:'meal_presets',
 photoEdit:'records',mediaEdit:'records',mealNoteEdit:'records',
};
const conflict=()=>assistantJson({error:'记录已发生变化，未覆盖后来的修改。请重新查看记录。'},409);
const jobActive="state='done' AND expires_at>unixepoch()*1000";
const targetId=(draft:ModuleDraft)=>draft.recordEditTarget?.id??draft.target?.id??draft.foodTarget?.id;
const jsonFields=(fields:string[])=>'json_object('+fields.map(key=>"'"+key+"',"+key).join(',')+')';
export function editTable(draft:ModuleDraft){
 const {action}=draft;
 switch(action.kind){
  case 'albumOrder': case 'albumVisibility': return 'photography_settings';
  case 'routineEdit': case 'weightEdit': case 'workoutEdit': return 'open_gym_state';
  case 'visitEdit': return 'travel_visits';
  case 'mealPresetEdit': return action.create?undefined:'meal_presets';
  default: return tables[action.kind];
 }
}

export async function editReceipt(db:D1Database,draft:ModuleDraft){
 const row=await db.prepare("SELECT json_extract(result,'$.appliedAt') AS applied,json_type(result,'$.editUndo.before') AS captured,json_extract(result,'$.editUndo.undoneAt') AS undone FROM private_assistant_jobs WHERE id=? AND "+jobActive).bind(draft.id).first<{applied:number;captured:string;undone:number}>();
 if(!row?.applied)return null;
 return assistantJson({ok:true,location:draft.recordEditTarget?.location??moduleInfo[draft.action.kind].location,undo:!!row.captured&&!row.undone,restored:!!row.undone});
}

// Capture once before entering the module's existing revision-checked save.
// A retry after an interrupted response retains the original snapshot.
export async function captureRevisionedEdit(db:D1Database,draft:ModuleDraft,table:Table){
 const cols=tableFields[table].split(' ');
 await db.prepare(`UPDATE private_assistant_jobs SET result=json_set(result,'$.editUndo',
  (SELECT json_object('before',${jsonFields(cols)},'revision',revision) FROM ${table} WHERE id=?1 AND write_id<>?2))
  WHERE id=?2 AND ${jobActive} AND json_extract(result,'$.appliedAt') IS NULL AND json_extract(result,'$.editUndo') IS NULL`)
  .bind(targetId(draft),draft.id).run();
}

type Row=LifeRecord & {imageId:string|null};
const recordColumns='id,kind,title,date,status,detail,image_id AS imageId,published,created_at AS createdAt';
const recordGuard='id=? AND kind=? AND title=? AND date=? AND status=? AND detail=? AND image_id IS ? AND published=? AND created_at=?';
const guardValues=(row:Row)=>[row.id,row.kind,row.title,row.date,row.status,row.detail,row.imageId,row.published,row.createdAt];
const idleAnalysis="NOT EXISTS(SELECT 1 FROM analysis_jobs WHERE id=records.id AND state IN ('queued','processing'))";

// Hash-versioned records have no write_id. Commit their change and receipt in
// one transaction so an identical change made elsewhere cannot claim an undo.
export async function saveTextEdit(db:D1Database,draft:ModuleDraft){
 const {action,recordEditTarget:target}=draft;
 if(!target||!(action.kind==='mediaEdit'||action.kind==='mealNoteEdit'))return conflict();
 const row=await db.prepare('SELECT '+recordColumns+' FROM records WHERE id=?').bind(target.id).first<Row>();
 const version=target.version;
 if(!row||!('before' in version)||await recordRevision(row)!==version.before)return await editReceipt(db,draft)??conflict();
 const media=action.kind==='mediaEdit';
 if(media?(version.kind!=='media'||row.imageId!==version.imageId||!['movie','book','music','game'].includes(row.kind)):row.kind!=='meal')return conflict();
 const detail=JSON.parse(row.detail);
 if(detail.training)return conflict();
 let status=row.status,next=row.detail;
 if(action.kind==='mealNoteEdit'){detail.notes=action.note;next=JSON.stringify(detail);}
 else{
  const change=action.changes;
  status=change.status??status;
  if(change.rating!==undefined)detail.media={...detail.media,rating:change.rating};
  if(change.notes!==undefined)detail.notes=change.notes;
  if(change.rating!==undefined||change.notes!==undefined)next=JSON.stringify(detail);
 }
 const after=await recordRevision({...row,status,detail:next});
 if(version.kind==='media'&&after!==version.after)return conflict();
 const result=await commitRecordEdit(db,draft.id,row,status,next,row.published,after);
 return await editReceipt(db,draft)??result;
}

export async function commitRecordEdit(db:D1Database,id:string,row:Row,status:string,next:string,published:number,after:string){
 const before={status:row.status,detail:row.detail,...(row.kind==='photo'?{published:row.published}:{})};
 const receipt=JSON.stringify({before,after,imageId:row.imageId,createdAt:row.createdAt});
 const written=await db.batch([
  db.prepare('UPDATE records SET status=?,detail=?,published=? WHERE '+recordGuard+(row.kind==='meal'?' AND '+idleAnalysis:'')+
   " AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND "+jobActive+" AND json_extract(result,'$.appliedAt') IS NULL)")
   .bind(status,next,published,...guardValues(row),id),
  db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.editUndo',json(?),'$.appliedAt',?) WHERE id=? AND changes()=1")
   .bind(receipt,Date.now(),id),
 ]);
 return written[0].meta.changes?assistantJson({ok:true}):conflict();
}

type LibraryTable='favorite_foods'|'meal_presets';

export async function saveLibraryEdit(db:D1Database,table:LibraryTable,jobId:string,id:string,before:string,after:string,createdAt:string){
 const column=tableFields[table];
 const snapshot=JSON.stringify({before:{[column]:before},after:await foodRevision(after),createdAt});
 const coverGuard=table==='favorite_foods'?" AND (json_extract(food,'$.coverImageId') IS NULL OR EXISTS (SELECT 1 FROM files WHERE files.id=json_extract(favorite_foods.food,'$.coverImageId')))":"";
 const [write]=await db.batch([
  db.prepare(`UPDATE ${table} SET ${column}=? WHERE id=? AND ${column}=? AND created_at=?`+coverGuard+
   " AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND "+jobActive+" AND json_extract(result,'$.appliedAt') IS NULL)")
   .bind(after,id,before,createdAt,jobId),
  db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.editUndo',json(?),'$.appliedAt',?) WHERE id=? AND changes()=1")
   .bind(snapshot,Date.now(),jobId),
 ]);
 return write.meta.changes?assistantJson({ok:true}):conflict();
}

export async function undoOrdinaryEdit(db:D1Database,draft:ModuleDraft,raw:string){
 const table=editTable(draft),id=targetId(draft);
 const {editUndo:snapshot,appliedAt}=JSON.parse(raw);
 if(!table||!id||!snapshot?.before||!appliedAt)return assistantJson({error:'这次编辑没有可用的撤回记录。'},409);
 if(snapshot.undoneAt)return await editReceipt(db,draft)??conflict();
 if(draft.action.kind==='scheduleOccurrence'||draft.action.kind==='taskBatchEdit'){
  await undoScheduleEdits(db,draft.id,snapshot);
  return await alreadyUndone()??conflict();
 }
 if(table==='photography_settings'){
  await undoAlbumEdit(db,draft.id,id,snapshot);
  return await alreadyUndone()??conflict();
 }
 if(table==='open_gym_state'){
  await undoGymEdit(db,draft,snapshot);
  return await alreadyUndone()??conflict();
 }
 if(table==='travel_visits'){
  await restoreAssistantVisit(db,draft.id,snapshot);
  return await alreadyUndone()??conflict();
 }
 const fields=tableFields[table].split(' ');
 const values=fields.map(field=>snapshot.before[field]);
 let sql='UPDATE '+table+' SET '+fields.map(field=>field==='summary'?"summary=json_set(?,'$.revision',revision+1)":field+'=?').join(',');
 if(table==='favorite_foods'||table==='meal_presets'){
  const column=tableFields[table];
  const row=await db.prepare(`SELECT ${column} AS raw,created_at FROM ${table} WHERE id=?`).bind(id).first<{raw:string;created_at:string}>();
  if(!row||row.created_at!==snapshot.createdAt||await foodRevision(row.raw)!==snapshot.after)return (await alreadyUndone())??conflict();
  sql+=` WHERE id=? AND ${column}=? AND created_at=?`;
  values.push(id,row.raw,row.created_at);
 }else if(table==='records'){
  const row=await db.prepare('SELECT '+recordColumns+' FROM records WHERE id=?').bind(id).first<Row>();
  if(!row||row.imageId!==snapshot.imageId||row.createdAt!==snapshot.createdAt||await recordRevision(row)!==snapshot.after)return (await alreadyUndone())??conflict();
  if(draft.action.kind==='photoEdit'){sql+=',published=?';values.push(snapshot.before.published);}
  sql+=' WHERE '+recordGuard+(row.kind==='meal'?' AND '+idleAnalysis:'');
  values.push(...guardValues(row));
 }else{
  if(table==='journal_entries'||table==='travel_plans'){sql+=',updated_at=?';values.push(new Date().toISOString());}
  sql+=',revision=revision+1,write_id=? WHERE id=? AND revision=? AND write_id=?';
  values.push(crypto.randomUUID(),id,snapshot.revision+1,draft.id);
 }
 sql+=" AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND "+jobActive+" AND json_type(result,'$.editUndo.undoneAt') IS NULL)";
 values.push(draft.id);
 await db.batch([db.prepare(sql).bind(...values),
  db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.editUndo.undoneAt',?) WHERE id=? AND changes()=1").bind(Date.now(),draft.id)]);
 return await alreadyUndone()??conflict();
 async function alreadyUndone(){
  const done=await db.prepare("SELECT id FROM private_assistant_jobs WHERE id=? AND json_extract(result,'$.editUndo.undoneAt') IS NOT NULL").bind(draft.id).first();
  return done?editReceipt(db,draft):null;
 }
}