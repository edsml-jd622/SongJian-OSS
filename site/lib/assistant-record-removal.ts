import { withAttachmentWrite } from './assistant-attachment-holds';
import { listPrivateFiles } from './private-file-storage';
import { z } from 'zod';
import type { ModuleDraft, RecordEditTarget } from './assistant-module-actions';
import type { siteRemove } from './assistant-expansion-actions';
import { foodRevision } from './meal-composition';
import { financeMoney, type FinanceCurrency } from './finance';
import { env } from './space-env';
import { editablePetProfile } from './assistant-record-edit';
import { petEventKinds } from './life-organizer';
import { currentSpace } from './space-context.mjs';
import { readPhotographySettings } from './photography-server';
import { withoutPhotographyImage } from './photography';

type RemovalAction = z.infer<typeof siteRemove>;
const recordColumns = 'id kind title date status detail image_id published created_at';
const financeColumns = 'id name amount currency category account note kind entry_date subscription_id scheduled_date revision write_id';
const records = {table:'records',columns:recordColumns,title:'title',date:'date'};
const finance = {table:'finance_entries',columns:financeColumns,title:'name',date:'entry_date'};
const objects = {
 journal:{table:'journal_entries',columns:'id date title content plain_text revision write_id created_at updated_at',
  title:'title',date:'date',label:'日记',location:'/space?section=journal',event:'songjian-journal-updated'},
 media:{...records,label:'文娱收藏',location:'/space?section=library',event:'songjian-records-updated'},
 meal:{...records,label:'整餐',location:'/space?section=meal',event:'songjian-records-updated'},
 income:{...finance,label:'收入流水',location:'/space?section=finance',event:'songjian-finance-updated'},
 expense:{...finance,label:'支出流水',location:'/space?section=finance',event:'songjian-finance-updated'},
 possession:{table:'possessions',columns:'id data summary revision write_id',
  title:"json_extract(data,'$.name')",date:"json_extract(data,'$.purchaseDate')",label:'物品',location:'/space?section=possessions',event:'songjian-possessions-updated'},
 visit:{table:'travel_visits',columns:'id place_id visited_on trip note revision write_id plan_id plan_stop_id',
  title:'(SELECT name FROM travel_places WHERE id=travel_visits.place_id)',date:'visited_on',label:'足迹',location:'/space?section=travel',event:'songjian-travel-updated'},
 favoriteFood:{table:'favorite_foods',columns:'id food created_at',
  title:"json_extract(food,'$.name')",date:'NULL',label:'个人食物',location:'/space?section=meal&mealTab=foods',event:'songjian-foods-updated'},
 mealPreset:{table:'meal_presets',columns:'id value created_at',
  title:"json_extract(value,'$.name')",date:'NULL',label:'常吃套餐',location:'/space?section=meal&mealTab=foods',event:'songjian-foods-updated'},
 travelPlan:{table:'travel_plans',columns:'id title payload revision write_id updated_at',
  title:'title',date:'NULL',label:'旅行计划',location:'/space?section=travel&travelTab=plan',event:'songjian-travel-updated'},
 pet:{table:'pet_profiles',columns:'id payload avatar_jpeg revision write_id created_at',
  title:"json_extract(payload,'$.name')",date:'NULL',label:'宠物档案',location:'/space?section=pets',event:'songjian-pets-updated'},
} as const;
type RemovalObject = typeof objects[keyof typeof objects];
const jsonColumns = (columns:string) => 'json_object('+columns.split(' ').map(key=>"'"+key+"',\""+key+"\"").join(',')+')';
const visitPlace = jsonColumns('id name latitude longitude country city');
const receiptSchema = z.object({row:z.string(),related:z.string().nullable(),filePrefix:z.string().optional(),files:z.array(z.unknown()).optional(),undoneAt:z.number().optional()});
const error = (error:string,status=409) => Response.json({error},{status});
const duplicate = () => Response.json({ok:true});

function relatedSql(action:RemovalAction) {
 if (action.object==='favoriteFood') return "(SELECT json_group_array(alias ORDER BY alias) FROM assistant_food_aliases WHERE food_id=favorite_foods.id)";
 if (action.object==='visit') return '(SELECT '+visitPlace+' FROM travel_places WHERE id=travel_visits.place_id)';
 return 'NULL';
}
function constraints(action:RemovalAction) {
 switch (action.object) {
  case 'media': return "kind IN ('book','movie','music','game') AND published=0";
  case 'meal': return "kind='meal' AND published=0 AND NOT EXISTS (SELECT 1 FROM analysis_jobs WHERE analysis_jobs.id=records.id AND state IN ('queued','processing'))";
  case 'income': return "kind='income'";
  case 'expense': return "kind='expense'";
  case 'travelPlan': return `NOT EXISTS (SELECT 1 FROM travel_visits WHERE plan_id=travel_plans.id)
   AND NOT EXISTS (SELECT 1 FROM assistant_travel_receipts WHERE trip_id=travel_plans.id AND undone_at IS NULL)
   AND NOT EXISTS (SELECT 1 FROM travel_plans p WHERE p.id<>travel_plans.id
    AND (json_extract(p.payload,'$.calendarReviewed.reference.tripId')=travel_plans.id
     OR EXISTS(SELECT 1 FROM json_each(p.payload,'$.days') d, json_each(d.value,'$.stops') s
      WHERE json_extract(s.value,'$.ticketSource')=travel_plans.id)))`;
  default: return '1';
 }
}
function snapshotQuery(object:RemovalObject,action:RemovalAction) {
 return `SELECT id,${object.title} AS name,${object.date} AS date,${jsonColumns(object.columns)} AS raw,${relatedSql(action)} AS related
  FROM ${object.table} WHERE ${constraints(action)}`;
}

export async function prepareRecordRemoval(db:D1Database,jobId:string,action:RemovalAction,target?:RecordEditTarget) {
 if (action.object==='petEvent') return preparePetEventRemoval(db,jobId,action,target);
 if (action.object==='photo') return preparePhotoRemoval(db,jobId,action,target);
 const object = objects[action.object];
 const date = action.date??null;
 const mediaType = action.object==='media'?action.mediaType??null:null;
 const onlyKind = mediaType ? ' AND kind=?' : '';
 const {results} = await db.prepare(snapshotQuery(object,action)+
  ` AND lower(trim(${object.title}))=lower(?) AND (? IS NULL OR ${object.date}=?) AND (? IS NULL OR id=?)${onlyKind}
  ORDER BY date DESC,id LIMIT 6`)
  .bind(action.name,date,date,target?.id??null,target?.id??null,...(mediaType?[mediaType]:[]))
  .all<{id:string;name:string;date:string|null;raw:string;related:string|null}>();
 if (results.length!==1) throw Error(results.length ? '找到多条'+object.label+'，请补充日期或类型。\n'+results.map(row=>row.name+' · '+(row.date??'日期未知')).join('\n')
  : '找不到可删除的'+object.label+'，请核对名称、日期'+(action.object==='travelPlan'?'和到访、日程及票券关联':'和记录状态')+'。');
 const row = results[0];
 const filePrefix=action.object==='pet'?'pets/files/'+row.id+'/':action.object==='travelPlan'?'travel/tickets/'+row.id+'/':null;
 async function readFiles(){
  if(!filePrefix)return [];
  if(!env.BUCKET)throw Error('附件存储暂不可用。');
  return listPrivateFiles(env.BUCKET,filePrefix);
 }
 const files=await readFiles();
 const receipt = {row:row.raw,related:row.related,...(files.length?{filePrefix:filePrefix!,files}:{})};
 const serialized = JSON.stringify(receipt);
 if (new TextEncoder().encode(serialized).byteLength>900000) throw Error('这条记录过大，无法在对话中保留恢复副本，请在对应模块管理。');
 const rows:RecordEditTarget['rows'] = [[object.label,row.name],['影响','删除这一条记录，可在草稿有效期内撤回']];
 if(files.length){
  const names=files.map(file=>file.name);
  let group='';
  for(const name of names){
   if(group.length+name.length>2100){rows.push(['随记录删除的附件',group]);group='';}
   group+=(group?'、':'')+name;
  }
  rows.push(['随记录删除的附件',group],['撤回后','恢复原附件及其关联位置']);
  if(rows.length>30)throw Error('附件列表过长，请在模块页核对后处理。');
 }
 if (row.date) rows.splice(1,0,['记录日期',row.date]);
 const data = JSON.parse(row.raw);
 if (action.object==='income'||action.object==='expense') {
  rows.push(['金额',financeMoney(data.amount,data.currency as FinanceCurrency)]);
  if (data.subscription_id) rows.push(['关联','此流水来自一次订阅扣款']);
 }
 if (action.object==='visit'&&data.plan_id) rows.push(['关联','行程中的到访关联也会移除']);
 if (action.object==='favoriteFood'&&row.related) rows.push(['个人别名',JSON.parse(row.related).length+' 个，随记录一起撤回或恢复']);
 if (action.object==='meal') rows.push(['已创建的分享','已分享的副本可在分享管理中撤销']);

 return {id:row.id,fingerprint:await foodRevision(serialized),rows,location:object.location,event:object.event,
  persist:async ():Promise<Response>=>{
   const commit=async(lockToken:string)=>{
   if (JSON.stringify(await readFiles())!==JSON.stringify(files))return error('附件已变化，请重新生成删除草稿。');
   const now=Date.now();
   const token=crypto.randomUUID();
   // Save the undo snapshot and remove its exact source in one D1 transaction.
   const pending = db.prepare(`UPDATE private_assistant_jobs SET result=json_set(result,'$.removal',json(?),'$.appliedAt',?)
    WHERE id=? AND state='done' AND expires_at>? AND json_type(result,'$.removal') IS NULL
    ${filePrefix?"AND EXISTS(SELECT 1 FROM assistant_attachment_holds WHERE prefix=? AND token=? AND state='writing' AND expires>?)":""}
    AND EXISTS (SELECT 1 FROM ${object.table} WHERE id=? AND ${constraints(action)}
     AND ${jsonColumns(object.columns)}=? AND ${relatedSql(action)} IS ?)`)
    .bind(JSON.stringify({...receipt,token}),now,jobId,now,...(filePrefix?[filePrefix,lockToken,now]:[]),row.id,row.raw,row.related);
   const remove = db.prepare(`DELETE FROM ${object.table} WHERE id=? AND ${jsonColumns(object.columns)}=?
    AND EXISTS (SELECT 1 FROM private_assistant_jobs WHERE id=? AND expires_at>? AND json_extract(result,'$.removal.token')=?
      AND json_extract(result,'$.removal.row')=? AND json_type(result,'$.removal.undoneAt') IS NULL)`)
    .bind(row.id,row.raw,jobId,now,token,row.raw);
   const hold=files.length?[db.prepare(`UPDATE assistant_attachment_holds SET state='held',token=?,expires=(SELECT expires_at FROM private_assistant_jobs WHERE id=?)
    WHERE prefix=? AND token=? AND changes()=1`).bind(jobId,jobId,filePrefix,lockToken)]:[];
   const [,deleted] = await db.batch([pending,remove,...hold]);
   if (deleted.meta.changes) return duplicate();
   const prior = await db.prepare("SELECT id FROM private_assistant_jobs WHERE id=? AND json_type(result,'$.removal')='object' AND json_type(result,'$.removal.undoneAt') IS NULL")
    .bind(jobId).first();
   return prior?duplicate():error('记录在预览后已更新，请重新生成删除草稿。');
   };
   return filePrefix?withAttachmentWrite(db,filePrefix,commit):commit('');
  }};
}

async function preparePhotoRemoval(db:D1Database,id:string,action:RemovalAction,target?:RecordEditTarget) {
 if (currentSpace()?.owner===false) throw Error('摄影作品由站主管理。');
 if (!/^\d{1,12}$/.test(action.name)) throw Error('请提供要删除的摄影作品编号。');
 const number=action.name.padStart(6,'0');
 const {results}=await db.prepare(`SELECT id,title,date,${jsonColumns(recordColumns)} AS record FROM records
  WHERE kind='photo' AND title=? AND (? IS NULL OR id=?) ORDER BY id LIMIT 2`)
  .bind(number,target?.id??null,target?.id??null).all<{id:string;title:string;date:string;record:string}>();
 if(results.length!==1)throw Error('没有找到唯一的摄影作品，请核对作品编号。');
 const row=results[0],{settings,raw}=await readPhotographySettings();
 const album=settings.series.find(item=>item.photoIds.includes(row.id));
 if (!album||!raw) throw Error('作品没有有效的专辑关联。');
 const next=JSON.stringify(withoutPhotographyImage(settings,row.id));
 const snapshot=JSON.stringify({record:row.record,raw,next});
 const rows:RecordEditTarget['rows']=[['摄影作品',row.title],['专辑',album.title],['拍摄日期',row.date],
  ['影响','作品将移出专辑。原封面或公开展示也会移除，可撤回']];
 return {id:row.id,fingerprint:await foodRevision(snapshot),rows,location:'/space?section=photo',
  event:'songjian-photography-updated' as const,persist:async()=>{
   const now=Date.now(),token=crypto.randomUUID();
   const eligible="EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND json_extract(result,'$.removal.token')=?)";
   const [, , removed]=await db.batch([
    db.prepare(`UPDATE private_assistant_jobs SET result=json_set(result,'$.removal',json(?),'$.appliedAt',?)
     WHERE id=? AND state='done' AND expires_at>? AND json_type(result,'$.removal') IS NULL
     AND EXISTS(SELECT 1 FROM photography_settings WHERE id='main' AND value=?)
     AND EXISTS(SELECT 1 FROM records WHERE id=? AND ${jsonColumns(recordColumns)}=?)`)
     .bind(JSON.stringify({row:snapshot,related:null,token}),now,id,now,raw,row.id,row.record),
    db.prepare(`UPDATE photography_settings SET value=? WHERE id='main' AND value=? AND ${eligible}`).bind(next,raw,id,token),
    db.prepare(`DELETE FROM records WHERE id=? AND kind='photo' AND ${eligible}`).bind(row.id,id,token),
   ]);
   return removed.meta.changes?duplicate():error('摄影作品或专辑已更新，请重新生成草稿。');
  }};
}

async function preparePetEventRemoval(db:D1Database,id:string,action:RemovalAction,target?:RecordEditTarget) {
 if (!action.petName) throw Error('请提供宠物档案名称和要删除的照护项目。');
 const {results}=await db.prepare(`SELECT id,payload,revision FROM pet_profiles WHERE lower(trim(json_extract(payload,'$.name')))=lower(?)
  AND (? IS NULL OR id=?) ORDER BY id LIMIT 2`).bind(action.petName,target?.id??null,target?.id??null)
  .all<{id:string;payload:string;revision:number}>();
 if (results.length!==1) throw Error('没有找到唯一的宠物档案，请核对名称。');
 const row=results[0],profile=editablePetProfile(row.payload);
 if (!profile) throw Error('无法读取这个宠物档案。');
 const label=(event:typeof profile.events[number])=>event.title||petEventKinds[event.kind];
 const events=profile.events.filter(event=>label(event).trim().toLowerCase()===action.name.toLowerCase()&&(!action.date||event.date===action.date));
 if (events.length!==1) throw Error(events.length?'有多条同名照护，请提供原日期。':'找不到符合条件的照护。');
 const event=events[0];
 const next=JSON.stringify({...profile,events:profile.events.filter(item=>item.id!==event.id)});
 const payload=JSON.stringify({id:row.id,payload:row.payload,next,revision:row.revision});
 if(new TextEncoder().encode(payload).byteLength>850000)throw Error('宠物档案内容过大，请在宠物页管理。');
 const rows:RecordEditTarget['rows']=[['宠物档案',profile.name],['照护项目',label(event)],['日期',event.date],
  ['影响','删除这一条照护事件，可在草稿有效期内撤回']];
 return {id:row.id,fingerprint:await foodRevision(payload),rows,location:'/space?section=pets',event:'songjian-pets-updated' as const,
  persist:async ()=>{
   const now=Date.now(),token=crypto.randomUUID();
   const [,updated]=await db.batch([
    db.prepare(`UPDATE private_assistant_jobs SET result=json_set(result,'$.removal',json(?),'$.appliedAt',?)
     WHERE id=? AND state='done' AND expires_at>? AND json_type(result,'$.removal') IS NULL
     AND EXISTS(SELECT 1 FROM pet_profiles WHERE id=? AND revision=? AND payload=?)`)
     .bind(JSON.stringify({row:payload,related:null,token}),now,id,now,row.id,row.revision,row.payload),
    db.prepare(`UPDATE pet_profiles SET payload=?,revision=revision+1,write_id=? WHERE id=? AND revision=?
     AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND json_extract(result,'$.removal.token')=?)`)
     .bind(next,id,row.id,row.revision,id,token),
   ]);
   return updated.meta.changes?duplicate():error('照护已经变更，请重新生成草稿。');
  }};
}

export async function undoRecordRemoval(db:D1Database,draft:ModuleDraft & {action:RemovalAction},rawResult:string) {
 const receipt = receiptSchema.safeParse(JSON.parse(rawResult).removal);
 if (!receipt.success) return error('这条记录尚未删除。');
 if (receipt.data.undoneAt) return duplicate();
 if (draft.action.object==='photo') {
  const snapshot=JSON.parse(receipt.data.row);
  const record=JSON.parse(snapshot.record);
  const values=recordColumns.split(' ');
  const now=Date.now();
  const [, , marked]=await db.batch([
   db.prepare(`INSERT INTO records(${values.join(',')}) SELECT ${values.map(()=>'?').join(',')}
    WHERE EXISTS(SELECT 1 FROM photography_settings WHERE id='main' AND value=?)
     AND EXISTS(SELECT 1 FROM files WHERE id=?)
     AND NOT EXISTS(SELECT 1 FROM records WHERE title=? AND kind='photo')
     AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND result=? AND expires_at>?)
    ON CONFLICT(id) DO NOTHING`).bind(...values.map(key=>record[key]),snapshot.next,record.image_id,record.title,draft.id,rawResult,now),
   db.prepare("UPDATE photography_settings SET value=? WHERE id='main' AND value=? AND changes()=1").bind(snapshot.raw,snapshot.next),
   db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.removal.undoneAt',?) WHERE id=? AND result=? AND changes()=1")
    .bind(now,draft.id,rawResult),
  ]);
  if(marked.meta.changes||await db.prepare("SELECT id FROM private_assistant_jobs WHERE id=? AND json_type(result,'$.removal.undoneAt')='integer'")
   .bind(draft.id).first()) return duplicate();
  return error('专辑或照片文件已有变更，无法撤回这次删除。');
 }
 if (draft.action.object==='petEvent') {
  const snapshot=JSON.parse(receipt.data.row);
  const now=Date.now();
  const [,marked]=await db.batch([
   db.prepare(`UPDATE pet_profiles SET payload=?,revision=revision+1,write_id=? WHERE id=? AND write_id=? AND revision=? AND payload=?
    AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND result=? AND expires_at>?)`)
    .bind(snapshot.payload,crypto.randomUUID(),snapshot.id,draft.id,snapshot.revision+1,snapshot.next,draft.id,rawResult,now),
   db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.removal.undoneAt',?) WHERE id=? AND result=? AND changes()=1")
    .bind(now,draft.id,rawResult),
  ]);
  if(marked.meta.changes||await db.prepare("SELECT id FROM private_assistant_jobs WHERE id=? AND json_type(result,'$.removal.undoneAt')='integer'")
   .bind(draft.id).first()) return duplicate();
  return error('宠物档案已有后续变更，无法撤回这次删除。');
 }
 const object = objects[draft.action.object];
 const data = JSON.parse(receipt.data.row) as Record<string,string|number|null>;
 const columns = object.columns.split(' ');
 if (columns.includes('revision')) data.revision = Number(data.revision)+1;
 if (draft.action.object==='possession') data.summary = JSON.stringify({...JSON.parse(String(data.summary)),revision:data.revision});
 const now = Date.now();
 const guard = "EXISTS (SELECT 1 FROM private_assistant_jobs WHERE id=? AND expires_at>? AND result=?)";
 const guardValues = [draft.id,now,rawResult];
 const commands:D1PreparedStatement[] = [];
 if (draft.action.object==='visit'&&receipt.data.related) {
  const place = JSON.parse(receipt.data.related);
  commands.push(db.prepare(`INSERT INTO travel_places (id,name,latitude,longitude,country,city) SELECT ?,?,?,?,?,?
   WHERE ${guard} AND NOT EXISTS (SELECT 1 FROM travel_visits WHERE id=? OR (plan_id=? AND plan_stop_id=?))
   ON CONFLICT(id) DO NOTHING`).bind(place.id,place.name,place.latitude,place.longitude,place.country,place.city,...guardValues,data.id,data.plan_id,data.plan_stop_id));
 }
 const prefix=receipt.data.filePrefix;
 if(prefix){
  if(!env.BUCKET)return error('附件存储暂不可用，请稍后重试。',503);
  const files=await listPrivateFiles(env.BUCKET,prefix);
  if(JSON.stringify(files)!==JSON.stringify(receipt.data.files))return error('附件已变化，无法完整恢复这条记录。');
 }
 if(prefix)commands.push(db.prepare(`DELETE FROM assistant_attachment_holds WHERE prefix=? AND token=? AND state='held' AND expires>?
  AND ${guard} AND NOT EXISTS(SELECT 1 FROM ${object.table} WHERE id=?)`).bind(prefix,draft.id,now,...guardValues,data.id));
 const aliases:string[] = draft.action.object==='favoriteFood'&&receipt.data.related ? JSON.parse(receipt.data.related) : [];
 const aliasAvailable = aliases.length ? ' AND NOT EXISTS (SELECT 1 FROM assistant_food_aliases WHERE alias IN (SELECT value FROM json_each(?)))' : '';
 commands.push(db.prepare(`INSERT INTO ${object.table} (${columns.join(',')}) SELECT ${columns.map(()=>'?').join(',')}
  WHERE ${guard}${prefix?" AND changes()=1":""}${aliasAvailable} ON CONFLICT DO NOTHING`)
  .bind(...columns.map(key=>data[key]),...guardValues,...(aliases.length?[JSON.stringify(aliases)]:[])));
 // The receipt is marked only for an insertion by this transaction, not for an existing unrelated record.
 commands.push(db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.removal.undoneAt',?) WHERE id=? AND result=? AND changes()=1")
  .bind(now,draft.id,rawResult));
 if (aliases.length) commands.push(db.prepare(`INSERT INTO assistant_food_aliases (alias,food_id)
  SELECT value,? FROM json_each(?) WHERE EXISTS (SELECT 1 FROM private_assistant_jobs WHERE id=? AND json_extract(result,'$.removal.undoneAt')=?)`)
  .bind(data.id,JSON.stringify(aliases),draft.id,now));
 try {
  const results = await db.batch(commands);
  if (results[commands.length-(aliases.length?2:1)].meta.changes) return duplicate();
 } catch {
  return error('关联记录已变化，暂时无法撤回删除。');
 }
 const saved = await db.prepare("SELECT id FROM private_assistant_jobs WHERE id=? AND json_type(result,'$.removal.undoneAt')='integer'").bind(draft.id).first();
 return saved?duplicate():error('记录编号或关联位置已被占用，无法撤回删除。');
}
