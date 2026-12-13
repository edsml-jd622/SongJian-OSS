import type { JSONContent } from '@tiptap/core';
import { POST as saveVisit } from '@/app/api/travel/route';
import { POST as saveVisitLinks } from '@/app/api/travel/links/route';
import { POST as saveTravelPlan } from '@/app/api/travel/plans/route';
import { PUT as saveJournal } from '@/app/api/journal/[[...path]]/route';
import { PUT as savePossession } from '@/app/api/possessions/[[...path]]/route';
import { POST as saveShare, DELETE as revokeShare } from '@/app/api/daily-shares/route';
import { saveAlbumEdit } from './assistant-album-undo';
import { POST as saveOrganizer } from '@/app/api/life-organizer/[module]/route';
import { POST as saveFinance } from '@/app/api/finance/route';
import { PATCH as changeRecord } from '@/app/api/records/[id]/route';
import { saveLibraryEdit, commitRecordEdit } from './assistant-edit-undo';
import { POST as addPreset } from '@/app/api/meal-presets/route';
import { POST as sharedFoodWrite } from '@/app/api/shared-food-libraries/route';
import { env } from './space-env';
import { currentSpace } from './space-context.mjs';
import { authorizeOwner } from './owner';
import { financeMoney, type FinanceSubscription } from './finance';
import { financeSubscriptionColumns } from './finance-data';
import { foodDefinitionSchema, foodRevision, fromLegacy } from './meal-composition';
import { foodUnitFactor } from './food-units';
import { mealPresetSchema } from './food-editing';
import { recordRevision, type LifeRecord } from './record';

import { possessionInput, eventText, validateTimeline } from './possessions';
import { travelPlace, type TravelPlace, type TravelVisit } from './travel';
import { saveAssistantVisit, placeMembers } from './assistant-visit-edit';
import { visitColumns } from './travel-visit-data';
import { getTravelPlan } from './travel-plan-data';
import { saveScheduleEdits } from './assistant-schedule-undo';
import { assistantWrite, applied } from './assistant-write-context';
import { gymSaveReceipt } from './assistant-gym-undo.mjs';
import { readOpenGymProfile, putState } from './open-gym/server.mjs';
import { exerciseIdsByName, labelOf } from './assistant-fitness-server';
import { dailyShareRecords, previewDailyShare } from './daily-share-server';
import { shareCandidates } from './daily-share';
import { readPhotographySettings } from './photography-server';
import { prepareRecordRemoval } from './assistant-record-removal';
import { editablePetProfile } from './assistant-record-edit';
import { occursOn, petEventKinds, petProfile, petSex, repeatLabels, scheduleFields } from './life-organizer';
import { expansionKinds, type ExpansionKind } from './assistant-expansion-actions';
import type { ModuleAction, ModuleDraft, RecordEditTarget } from './assistant-module-actions';

export type ExpansionAction = Extract<ModuleAction,{kind:ExpansionKind}>;
type Rows = RecordEditTarget['rows'];
type Prepared = {id:string; fingerprint:string; rows:Rows; location?:string; event?:RecordEditTarget['event'];
 sharePreview?:RecordEditTarget['sharePreview'];
 persist:(request:Request)=>Promise<Response>};
type WriteRow = {id:string; revision:number; write_id:string};
const exact = (left:string,right:string) => left.trim().toLowerCase()===right.trim().toLowerCase();
const trim = (value:unknown) => String(value??'').trim().slice(0,1000)||'未填写';
const ok = () => Response.json({ok:true});
const stale = () => Response.json({error:'记录在预览后已更新，请重新生成草稿。'}, {status:409});
const fields = (rows:Rows,label:string,before:unknown,after:unknown) => {
 if (before !== after) rows.push([label,trim(before)+' → '+trim(after)]);
};
function one<T>(items:T[],label:string,identify:(value:T)=>string) {
 if (items.length===1) return items[0];
 if (!items.length) throw Error('找不到符合条件的'+label+'，请核对记录上的名称和日期。');
 throw Error('找到多条'+label+'，请补充日期或完整名称。\n'+items.slice(0,6).map(value=>'• '+identify(value)).join('\n'));
}
function requireDifference(rows:Rows,count:number) {
 if (rows.length===count) throw Error('这条记录已经是你指定的值。');
}
export function expansionAction(action:ModuleAction):action is ExpansionAction {
 return expansionKinds.some(kind=>kind===action.kind);
}
function requestForChange(request:Request,path:string,method:'POST'|'PUT'|'DELETE'|'PATCH',body?:unknown) {
 const headers = new Headers(request.headers);
 headers.delete('Content-Length');
 headers.set('Content-Type','application/json');
 return new Request(new URL(path,request.url),{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
}
const recordColumns='id,kind,title,date,status,detail,image_id AS imageId,published,created_at AS createdAt';

function replaceJournalText(content:JSONContent,before:string,after:string) {
 let matches=0;
 function visit(node:JSONContent):JSONContent {
  if (node.type==='text' && typeof node.text==='string') {
   const pieces = node.text.split(before);
   matches += pieces.length-1;
   return {...node,text:pieces.join(after)};
  }
  return node.content ? {...node,content:node.content.map(visit).filter(child=>child.type!=='text'||child.text)} : node;
 }
 const updated = visit(content);
 if (matches!==1) throw Error(matches ? '正文中有多处相同文字，请提供一段更完整的原句。' : '找不到完整原句。请提供同一段、同一格式内的原文。');
 return updated;
}

type GymWeight = {d:string;t:number;w:number};
type GymSet = {w?:number|null;r?:number|null;sec?:number|null;done:boolean;mode?:string};
type GymEntry = {id:string;mode?:string;sets:GymSet[]};
type GymWorkout = {id:string;d:string;name:string;entries:GymEntry[]};
type RoutineEntry = {id:string;sets?:number;reps?:number;weight?:number;mode?:string};
type GymProfile = {unit:'kg'|'lb';bodyweight?:GymWeight[];workouts:GymWorkout[];customEx?:{id:string;n:string}[];
 routines?:{id:string;name:string;ex:RoutineEntry[]}[]};
function convertWeight(value:number,from:'kg'|'lb',to:'kg'|'lb') {
 return Math.round((from===to?value:to==='kg'?value/2.2046226218:value*2.2046226218)*1000)/1000;
}

async function prepare(db:D1Database,id:string,action:ExpansionAction,target?:RecordEditTarget):Promise<Prepared> {
 switch (action.kind) {
  case 'journalEdit': {
   const {date=null,changes} = action;
   const title=action.title||null;
   if(!title&&!date)throw Error('请告诉我原日记的日期或标题。');
   const {results} = await db.prepare(`SELECT id,title,date,content,revision,write_id FROM journal_entries
    WHERE (? IS NULL OR lower(trim(title))=lower(?)) AND (? IS NULL OR date=?) AND (? IS NULL OR id=?) ORDER BY date DESC,id LIMIT 6`)
    .bind(title,title,date,date,target?.id??null,target?.id??null).all<WriteRow & {title:string;date:string;content:string}>();
   if(date&&!title){
    if(!results.length)throw Error('没有找到日记，查询日期为 '+date+'，请核对日期。');
    if(results.length>1)throw Error('当天（'+date+'）有多篇日记，请回复要修改的原标题。\n'+results.map(r=>'• '+(r.title||'无标题')).join('\n'));
   }
   const row = one(results,'日记',value=>value.title+' · '+value.date);
   const rows:Rows = [['日记',row.title],['原日期',row.date]];
   fields(rows,'标题',row.title,changes.title??row.title);
   fields(rows,'日期',row.date,changes.date??row.date);
   let content:JSONContent = JSON.parse(row.content);
   if (changes.replace) {
    const {before,after} = changes.replace;
    fields(rows,'正文替换',before,after);
    content = replaceJournalText(content,before,after);
   }
   requireDifference(rows,2);
   return {id:row.id,rows,fingerprint:await foodRevision(String(row.revision)),
    persist:request=>saveJournal(requestForChange(request,'/api/journal/'+row.id,'PUT',{
     title:changes.title??row.title,date:changes.date??row.date,content,revision:row.revision,writeId:id,
    }))};
  }
  case 'possessionEdit': {
   const {name,date=null,changes} = action;
   const {results} = await db.prepare(`SELECT id,data,revision,write_id FROM possessions WHERE lower(trim(json_extract(data,'$.name')))=lower(?)
    AND (? IS NULL OR json_extract(data,'$.purchaseDate')=?) AND (? IS NULL OR id=?) ORDER BY id LIMIT 6`)
    .bind(name,date,date,target?.id??null,target?.id??null).all<WriteRow & {data:string}>();
   const row = one(results,'物品',value=>JSON.parse(value.data).purchaseDate);
   const old = possessionInput.parse(JSON.parse(row.data));
   const {event,care,...profile} = changes;
   const next = possessionInput.parse({...old,...profile,...(care?{care:{...old.care,...care}}:{}),
    events:[...old.events,...(event?[{...event,id,note:event.note??''}]:[])]});
   const error = validateTimeline(next);
   if (error) throw Error(error);
   const rows:Rows = [['物品',old.name],['原购入日期',old.purchaseDate]];
   const labels = {name:'名称',purchaseDate:'购入日期',price:'购入价格',category:'分类',notes:'备注'} as const;
   for (const field of Object.keys(profile) as (keyof typeof labels)[]) {
    if (field==='price') fields(rows,labels.price,financeMoney(old.price,old.currency),financeMoney(next.price,old.currency));
    else fields(rows,labels[field],old[field],next[field]);
   }
   if (care) {
    const labels = {seller:'商家',returnBy:'退货截止',warrantyUntil:'保修截止',expiresOn:'保质截止',openedOn:'开封日期',openMonths:'开封后月数'} as const;
    const changed = (Object.keys(care) as (keyof typeof labels)[]).filter(key=>old.care?.[key]!==next.care?.[key]);
    if (changed.length) rows.push(['到期与商家',changed.map(key=>labels[key]+' '+trim(old.care?.[key])+' → '+trim(next.care?.[key])).join('\n')]);
   }
   if (event) rows.push([eventText[event.type],event.date+' · '+financeMoney(event.amount,old.currency)+(event.note?' · '+event.note:'')]);
   requireDifference(rows,2);
   return {id:row.id,rows,fingerprint:await foodRevision(String(row.revision)),
    persist:request=>savePossession(requestForChange(request,'/api/possessions/'+row.id,'PUT',{
     item:next,revision:row.revision,writeId:id,editProfile:!!care,
    }))};
  }
  case 'visitAdd': {
   const {date,place,city,country,latitude,longitude} = action;
   const {results} = await db.prepare(`SELECT id,name,latitude,longitude,country,city FROM travel_places
    WHERE lower(trim(name))=lower(?) AND (? IS NULL OR lower(trim(city))=lower(?)) AND (? IS NULL OR country=?) ORDER BY id LIMIT 6`)
    .bind(place,city??null,city??null,country??null,country??null).all<TravelPlace>();
   const existing = latitude===undefined && longitude===undefined ? one(results,'地点',row=>row.name+' · '+row.city+' '+row.country) : null;
   const location = travelPlace.safeParse(existing??{id,name:place,latitude,longitude,city:city??'',country:country??''});
   if (!location.success) throw Error('请提供现有足迹地点的完整名称，或给出新地点的经纬度。');
   const rows:Rows = [['地点',location.data.name],['到访日期',date],['地图位置',[
    location.data.city,location.data.country,location.data.latitude.toFixed(5)+', '+location.data.longitude.toFixed(5),
   ].filter(Boolean).join(' · ')]];
   if (action.trip) rows.push(['旅程名称',action.trip]);
   if (action.note) rows.push(['备注',action.note]);
   return {id,fingerprint:await foodRevision(JSON.stringify(location.data)),rows,persist:request=>saveVisit(requestForChange(request,'/api/travel','POST',{
    action:'add',id,writeId:id,place:location.data,visit:{date,trip:action.trip??'',note:action.note??''},
   }))};
  }
  case 'visitEdit': {
   const {place,date=null,changes} = action;
   const {results} = await db.prepare(`SELECT ${visitColumns},v.write_id,l.name,l.city,l.country,${placeMembers} AS members,
    (SELECT count(*) FROM travel_visits WHERE place_id=l.id) AS linked
    FROM travel_visits v JOIN travel_places l ON l.id=v.place_id LEFT JOIN travel_plans p ON p.id=v.plan_id
    WHERE lower(trim(l.name))=lower(?) AND (? IS NULL OR v.visited_on=?) AND (? IS NULL OR v.id=?) ORDER BY v.visited_on DESC,v.id LIMIT 6`)
    .bind(place,date,date,target?.id??null,target?.id??null).all<TravelVisit & {write_id:string;name:string;city:string;country:string;members:string;linked:number}>();
   const row = one(results,'足迹',value=>value.name+' · '+(value.date??'日期未知'));
   const rows:Rows = [['地点',row.name],['原到访日期',row.date??'日期未知']];
   for (const [key,label] of [['date','到访日期'],['name','地点名称'],['trip','旅程名称'],['note','备注'],['city','城市'],['country','国家或地区']] as const) {
    if (changes[key]!==undefined) fields(rows,label,row[key],changes[key]);
   }
   const plan=changes.plan ? one((await db.prepare('SELECT id,title FROM travel_plans WHERE lower(trim(title))=lower(?) LIMIT 6')
    .bind(changes.plan).all<{id:string;title:string}>()).results,'旅行计划',item=>item.title):null;
   if (changes.plan!==undefined) fields(rows,'旅行关联',row.planTitle??'未关联',plan?.title??'未关联');
   requireDifference(rows,2);
   const location = row.city!==(changes.city??row.city) || row.country!==(changes.country??row.country) || row.name!==(changes.name??row.name)
    ? {city:changes.city??row.city,country:changes.country??row.country,name:changes.name}:undefined;
   if (location && row.linked>1) rows.push(['影响范围','同一地点的 '+row.linked+' 次到访']);
   if (changes.plan!==undefined&&row.planStopId&&plan?.id!==row.planId) rows.push(['原安排','将解除与原行程内具体安排的关联']);
   const visit = {date:changes.date??row.date,trip:changes.trip??row.trip,note:changes.note??row.note,
    ...(changes.plan!==undefined?{planId:plan?.id??null}:{})};
   return {id:row.id,rows,fingerprint:await foodRevision(JSON.stringify([row.revision,row.name,row.city,row.country,row.linked,plan?.id])),
    persist:()=>saveAssistantVisit(db,id,row,{id:row.id,writeId:id,action:'edit',revision:row.revision,visit,location})};
  }
  case 'tripVisitsEdit': {
   const {results}=await db.prepare('SELECT id,title FROM travel_plans WHERE lower(trim(title))=lower(?) AND (? IS NULL OR id=?) ORDER BY id LIMIT 6')
    .bind(action.trip,target?.id??null,target?.id??null).all<{id:string;title:string}>();
   const identity=one(results,'旅行计划',item=>item.title);
   const plan=await getTravelPlan(db,identity.id);
   if (!plan) throw Error('找不到这份旅行。');
   const rows:Rows=[['旅行计划',plan.title]];
   const entries=await Promise.all(action.stops.map(async item=>{
    const match=one(plan.days.flatMap(day=>day.stops.map(stop=>({day,stop}))).filter(({day,stop})=>
     exact(stop.title,item.title)&&(!item.plannedDate||day.date===item.plannedDate)),
    '行程安排',value=>(value.day.date??'未定日期')+' · '+value.stop.title);
    const {day,stop}=match;
    const date=item.visitedOn??day.date;
    if (!date) throw Error('请提供「'+stop.title+'」的实际到访日期。');
    if (item.existingName) {
     const {results}=await db.prepare(`SELECT v.id,v.revision FROM travel_visits v JOIN travel_places p ON p.id=v.place_id
      WHERE v.visited_on=? AND lower(trim(p.name))=lower(?)
      AND (v.plan_id IS NULL OR v.plan_id=?) AND (v.plan_stop_id IS NULL OR v.plan_stop_id=?) ORDER BY v.id LIMIT 6`)
      .bind(date,item.existingName,plan.id,stop.id).all<{id:string;revision:number}>();
     const existing=one(results,'同日旧足迹',()=>item.existingName??'');
     return {label:'关联旧足迹',title:stop.title,date,body:{stop:stop.id,date,existing}};
    }
    if (!stop.point) throw Error('「'+stop.title+'」缺少地图坐标，请先补上地点，或关联旧足迹。');
    return {label:'确认到访',title:stop.title,date,body:{stop:stop.id,date,
     place:{...stop.point,city:'',country:''}}};
   }));
   if (new Set(entries.map(value=>value.body.stop)).size!==entries.length) throw Error('同一个行程安排只需确认一次。');
   rows.push(...entries.map((value,index):[string,string]=>[value.label+' '+(index+1),value.date+' · '+value.title]));
   return {id:plan.id,rows,location:'/space?section=travel&travelTab=plan&trip='+plan.id,
    fingerprint:await foodRevision(JSON.stringify([plan.revision,entries.map(value=>value.body)])),
    persist:request=>saveVisitLinks(assistantWrite(requestForChange(request,'/api/travel/links','POST',{
     trip:plan.id,revision:plan.revision,entries:entries.map(value=>value.body),
    }),id))};
  }
  case 'travelPlanOptions': {
   const {results}=await db.prepare('SELECT id,title FROM travel_plans WHERE lower(trim(title))=lower(?) AND (? IS NULL OR id=?) ORDER BY id LIMIT 6')
    .bind(action.trip,target?.id??null,target?.id??null).all<{id:string;title:string}>();
   const reference=one(results,'旅行计划',item=>item.title);
   const raw=await getTravelPlan(db,reference.id);
   if (!raw) throw Error('找不到这份旅行。');
   const {id:trip,revision,...plan}=raw;
   const day=one(plan.days.filter(item=>item.date===action.date),'行程日期',item=>item.date??'未定日期');
   const rows:Rows=[['旅行计划',plan.title],['日期',action.date]];
   let stops=[...day.stops];
   if (action.order) {
    const ordered=action.order.map(title=>one(stops.filter(item=>exact(item.title,title)),'安排',item=>item.title));
    if (ordered.length!==stops.length||new Set(ordered.map(item=>item.id)).size!==stops.length) throw Error('请列出当天全部安排，每项一次。');
    const sequence=(items:typeof stops)=>items.map(item=>item.title).join(' → ');
    if (sequence(stops)!==sequence(ordered)) {
     for (const item of ordered) rows.push(['顺序 '+(ordered.indexOf(item)+1),item.title]);
    }
    stops=ordered;
   }
   if (action.point||action.locked!==undefined) {
    const stop=one(stops.filter(item=>action.stop&&exact(item.title,action.stop)),'安排',item=>item.title);
    const replacement={...stop,...(action.point?{point:action.point}:{}),
     ...(action.locked!==undefined?{locked:action.locked}:{})};
    fields(rows,'锁定状态',stop.locked?'已锁定':'未锁定',replacement.locked?'已锁定':'未锁定');
    const coordinate=(point:typeof stop.point)=>point?point.latitude+', '+point.longitude:'无坐标';
    fields(rows,'地图坐标',coordinate(stop.point),coordinate(replacement.point));
    stops=stops.map(item=>item.id===stop.id?replacement:item);
   }
   requireDifference(rows,2);
   const next={...plan,days:plan.days.map(item=>item.id===day.id?{...day,stops}:item)};
   return {id:trip,rows,fingerprint:await foodRevision(String(revision)),location:'/space?section=travel&travelTab=plan&trip='+trip,
    persist:request=>saveTravelPlan(requestForChange(request,'/api/travel/plans','POST',{id:trip,writeId:id,revision,plan:next}))};
  }
  case 'workoutAdd': {
   const row = await readOpenGymProfile(db);
   const data:GymProfile = row?JSON.parse(row.state):{unit:'kg',workouts:[],...{routines:[],lang:'zh',bodyweight:[],week:{},dayPlan:{}}};
   const rows:Rows = [['训练',action.title],['日期',action.date]];
   if (action.minutes!==undefined) rows.push(['训练时长',action.minutes+' 分钟']);
   const entries = action.exercises.map((value,index)=>{
    const exerciseId = one(exerciseIdsByName(data,value.name),'动作',key=>labelOf(data,key)??key);
    const sets:GymSet[] = value.sets.map(item=>({
     w:item.weight===undefined?null:convertWeight(item.weight,item.unit??data.unit,data.unit),...(item.sec===undefined?{r:item.reps,mode:'reps'}:{sec:item.sec,mode:'time'}),done:true,
    }));
    rows.push(['动作 '+(index+1),value.name+' · '+sets.map(set=>(set.w===null?'':set.w+' '+data.unit+' × ')+(set.sec===undefined?set.r+' 次':set.sec+' 秒')).join('，')]);
    return {id:exerciseId,mode:sets[0].mode,sets};
   });
   if (new Set(entries.map(entry=>entry.id)).size!==entries.length) throw Error('同一动作的各组请写在一起。');
   const start = Date.parse(action.date+'T12:00:00Z');
   const workout = {id,d:action.date,name:action.title,entries,start,end:start+(action.minutes??0)*60000,
    songjianTimePrecision:'date-duration',routineId:null,routineIds:[],prs:[],note:''};
   return {id,rows,fingerprint:await foodRevision(row?.write_id??''),persist:()=>putState(db,{
    baseRev:row?.revision??0,baseWid:row?.write_id,state:{...data,workouts:[...data.workouts,workout]},
   })};
  }
  case 'routineEdit':
  case 'weightEdit':
  case 'workoutEdit': {
   const row = await readOpenGymProfile(db);
   if (!row) throw Error('这个空间还没有 openGym 记录。');
   const data = JSON.parse(row.state) as GymProfile;
   const rows:Rows = action.kind==='routineEdit'?[['模板',action.name]]:[['日期',action.date]];
   let key:string;
   const paths:(string|number)[][]=[];
   if (action.kind==='routineEdit') {
    const routine=one((data.routines??[]).filter(row=>exact(row.name,action.name)&&(!target||row.id===target.id)),
     '训练模板',item=>item.name);
    key=routine.id;
    if (action.rename!==undefined) {
     fields(rows,'名称',routine.name,action.rename);
     paths.push(['name']);
     routine.name=action.rename;
    }
    if (action.changes) {
     const {sets,reps,weight,unit}=action.changes;
     const name=action.exercise;
     if (!name) throw Error('请提供要更正的动作名称。');
     const entry=one(routine.ex.filter(value=>exact(labelOf(data,value.id)??value.id,name)),
      '模板动作',value=>labelOf(data,value.id)??value.id);
     if ((reps!==undefined||weight!==undefined)&&![undefined,'reps'].includes(entry.mode)) throw Error('该动作不是按次数与重量记录的训练。');
     const nextWeight=weight===undefined?entry.weight:convertWeight(weight,unit??data.unit,data.unit);
     if (sets!==undefined) fields(rows,'组数',entry.sets,sets);
     if (reps!==undefined) fields(rows,'次数',entry.reps,reps);
     if (weight!==undefined) fields(rows,'重量',entry.weight,nextWeight);
     for(const field of ['sets','reps','weight'] as const)if(action.changes[field]!==undefined)paths.push(['ex',routine.ex.indexOf(entry),field]);
     Object.assign(entry,{...(sets!==undefined?{sets}:{}),...(reps!==undefined?{reps}:{}),...(weight!==undefined?{weight:nextWeight}:{})});
     requireDifference(rows,1);
     rows.push(['动作',name]);
    }
    requireDifference(rows,1);
   } else if (action.kind==='weightEdit') {
    const {previous} = action;
    const matches = (data.bodyweight??[]).filter(value=>value.d===action.date && (!target||target.id===String(value.t)) &&
     (!previous || Math.abs(value.w-convertWeight(previous.amount,previous.unit,data.unit))<0.015));
    const entry = one(matches,'称重记录',item=>item.w+' '+data.unit);
    key = String(entry.t);
    const weight = convertWeight(action.amount,action.unit,data.unit);
    fields(rows,'体重',entry.w+' '+data.unit,weight+' '+data.unit);
    requireDifference(rows,1);
    paths.push(['w']);
    entry.w = weight;
   } else {
    const exercise = action.exercise;
    const exerciseIds=exerciseIdsByName(data,exercise);
    const matches = data.workouts.filter(workout=>workout.d===action.date && (!target||workout.id===target.id) &&
     (!action.workout||exact(workout.name,action.workout)) &&
     workout.entries.some(entry=>exerciseIds.includes(entry.id)));
    const workout = one(matches,'训练',value=>value.name);
    const exerciseEntry = one(workout.entries.filter(entry=>exerciseIds.includes(entry.id)),
     '动作',entry=>labelOf(data,entry.id)??entry.id);
    const sets = exerciseEntry.sets.filter(set=>set.done);
    const set = sets[action.set-1];
    if (!set) throw Error('请提供已完成的训练组号。');
    const mode=set.mode??exerciseEntry.mode??'reps';
    if (!['time','reps'].includes(mode) || (action.changes.sec!==undefined && mode!=='time') || (action.changes.reps!==undefined && mode!=='reps')) throw Error('请按这组原本的记录方式修改次数或时长。');
    key = workout.id;
    const setPath=['entries',workout.entries.indexOf(exerciseEntry),'sets',exerciseEntry.sets.indexOf(set)];
    if(action.changes.weight!==undefined)paths.push([...setPath,'w']);
    if(action.changes.reps!==undefined)paths.push([...setPath,'r']);
    rows.push(['训练',workout.name||'训练'],['动作与组次',exercise+' · 第 '+action.set+' 组']);
    if (action.changes.weight!==undefined) {
     const weight = convertWeight(action.changes.weight,action.changes.unit??data.unit,data.unit);
     fields(rows,'重量',set.w==null?'未填写':set.w+' '+data.unit,weight+' '+data.unit);
     set.w = weight;
    }
    if (action.changes.sec!==undefined) {
     paths.push([...setPath,'sec']);
     fields(rows,'时长',set.sec==null?'未填写':set.sec+' 秒',action.changes.sec+' 秒');
     set.sec=action.changes.sec;
    }
    if (action.changes.reps!==undefined) {
     fields(rows,'次数',set.r,action.changes.reps);
     set.r = action.changes.reps;
    }
    requireDifference(rows,3);
   }
   return {id:key,rows,fingerprint:await foodRevision(row.write_id),persist:()=>putState(db,{
    baseRev:row.revision,baseWid:row.write_id,state:data,
   },{assistantEdit:gymSaveReceipt(id,action,key,paths)})};
  }
  case 'dailyShare': {
   const candidates = shareCandidates(await dailyShareRecords(action.date),action.date).filter(row=>action.scope==='both'||row.kind===action.scope);
   const selected = action.titles ? action.titles.map(title=>one(candidates.filter(row=>exact(row.title,title)),'分享记录',row=>row.title)) : candidates;
   if (!selected.length||selected.length>60||new Set(selected.map(row=>row.id)).size!==selected.length) throw Error('请选择当天 1–60 条不同的已完成记录。');
   const selection = {date:action.date,details:action.details,recordIds:selected.map(row=>row.id)};
   const {expected,snapshot} = await previewDailyShare(selection);
   const rows:Rows = [['日期',action.date],['可见范围','任何持有链接的人'],['内容',selected.length+' 条记录'],
    ['明细',action.details?'包含食物及训练明细':'仅摘要'],['有效期',action.expiresDays?action.expiresDays+' 天':'不限']];
   return {id,rows,fingerprint:expected,sharePreview:snapshot,persist:request=>saveShare(requestForChange(request,'/api/daily-shares','POST',{
    ...selection,expected,requestId:id,expiresDays:action.expiresDays,
   }))};
  }
  case 'shareRevoke': {
   const {date=null,shareId=null} = action;
   if (!date && !shareId) throw Error('请提供分享链接或分享记录的日期。');
   const {results} = await db.prepare(`SELECT id,created_at,json_extract(snapshot,'$.date') AS date FROM daily_shares
    WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?) AND (? IS NULL OR id=?)
    AND (? IS NULL OR json_extract(snapshot,'$.date')=?) ORDER BY created_at DESC,id LIMIT 6`)
    .bind(new Date().toISOString(),shareId??target?.id??null,shareId??target?.id??null,date,date)
    .all<{id:string;created_at:string;date:string}>();
   const row = one(results,'分享',value=>value.date+' · '+value.created_at.slice(0,16).replace('T',' '));
   return {id:row.id,fingerprint:await foodRevision(JSON.stringify(row)),
    rows:[['分享日期',row.date],['创建时间',row.created_at],['影响','此分享链接将失效']],
    persist:request=>revokeShare(requestForChange(request,'/api/daily-shares','DELETE',{id:row.id}))};
  }
  case 'scheduleEdit': {
   const {title,date=null,entryKind=null,changes} = action;
   const {results} = await db.prepare(`SELECT id,payload,revision,write_id FROM schedule_entries
    WHERE lower(trim(json_extract(payload,'$.title')))=lower(?) AND (? IS NULL OR local_date=?) AND (? IS NULL OR kind=?)
    AND (? IS NULL OR id=?) ORDER BY local_date DESC,id LIMIT 6`).bind(title,date,date,entryKind,entryKind,target?.id??null,target?.id??null)
    .all<WriteRow & {payload:string}>();
   const row = one(results,'日程或待办',value=>JSON.parse(value.payload).date||'未指定日期');
   const old = scheduleFields.parse(JSON.parse(row.payload));
   const next = scheduleFields.safeParse({...old,...changes});
   if (!next.success) throw Error('请核对首次日期和重复规则。');
   const rows:Rows = [[old.kind==='task'?'待办':'日程',old.title],['日期',old.date||'未指定']];
   fields(rows,'标题',old.title,next.data.title);
   fields(rows,'地点',old.place,next.data.place);
   fields(rows,'备注',old.note,next.data.note);
   fields(rows,'重复',repeatLabels[old.repeat],repeatLabels[next.data.repeat]);
   requireDifference(rows,2);
   if (old.repeat!=='none'||next.data.repeat!=='none') rows.push(['影响范围','整个重复日程系列']);
   return {id:row.id,rows,fingerprint:await foodRevision(String(row.revision)),
    persist:request=>saveOrganizer(requestForChange(request,'/api/life-organizer/schedule','POST',{
     action:'save',id:row.id,revision:row.revision,writeId:id,data:next.data,
    }),{params:Promise.resolve({module:'schedule'})})};
  }
  case 'scheduleOccurrence': {
   const {title,date,skip,changes}=action;
   const {results}=await db.prepare(`SELECT id,payload,revision,write_id FROM schedule_entries WHERE kind='event' AND repeats!='none'
    AND lower(trim(json_extract(payload,'$.title')))=lower(?) AND local_date<=? AND (? IS NULL OR id=?) ORDER BY local_date,id LIMIT 60`)
    .bind(title,date,target?.id??null,target?.id??null).all<WriteRow & {payload:string}>();
   const candidates=results.map(row=>({row,entry:{...scheduleFields.parse(JSON.parse(row.payload)),id:row.id,revision:row.revision}})).
    filter(({entry})=>occursOn(entry,date));
   const {row,entry}=one(candidates,'当天的重复日程',value=>value.entry.title+' · '+value.entry.start);
   const {id:unusedId,revision:unusedRev,skippedDates,...fieldsOfEntry}=entry;
   const original=scheduleFields.safeParse({...fieldsOfEntry,skippedDates:[...(skippedDates??[]),date].sort()});
   if (!original.success) throw Error('这个重复系列的例外已达数量上限。');
   const rows:Rows=[['日程',entry.title],['原安排',date+' '+entry.start+(entry.end?'–'+entry.end:'')]];
   const changed=skip?null:scheduleFields.safeParse({...fieldsOfEntry,date,...changes,repeat:'none'});
   if (skip) rows.push(['操作','跳过这一次']);
   else {
    if (!changed?.success) throw Error('请核对修改后的日期、开始时间和结束时间。');
    const next=changed.data;
    fields(rows,'日期',date,next.date);
    fields(rows,'开始时间',entry.start,next.start);
    fields(rows,'结束时间',entry.end,next.end);
    fields(rows,'标题',entry.title,next.title);
    fields(rows,'地点',entry.place,next.place);
    fields(rows,'备注',entry.note,next.note);
    requireDifference(rows,2);
   }
   const next=changed?.success?changed.data:null;
   return {id:row.id,rows,fingerprint:await foodRevision(String(row.revision)),persist:()=>saveScheduleEdits(db,id,
    [{id:row.id,revision:row.revision,payload:row.payload,next:JSON.stringify(original.data)}],
    next?{date:next.date,payload:JSON.stringify(next)}:null)};
  }
  case 'taskBatchEdit': {
   const matches=await Promise.all(action.tasks.map(async task=>{
    const date=task.date??null;
    const {results}=await db.prepare(`SELECT id,local_date AS date,revision,payload FROM schedule_entries WHERE kind='task' AND repeats='none'
     AND lower(trim(json_extract(payload,'$.title')))=lower(?) AND (? IS NULL OR local_date=?) ORDER BY local_date,id LIMIT 6`)
     .bind(task.title,date,date).all<{id:string;date:string;revision:number;payload:string}>();
    return one(results,'待办「'+task.title+'」',value=>value.date||'未设置日期');
   }));
   if (new Set(matches.map(row=>row.id)).size!==matches.length) throw Error('同一待办只需列出一次。');
   const changed=matches.filter(row=>!!JSON.parse(row.payload).done!==action.done);
   if (!changed.length) throw Error('这些待办已经是你指定的状态。');
   const rows:Rows=[['操作',action.done?'标记完成':'重新打开'],...changed.map((row,index):[string,string]=>
    ['待办 '+(index+1),JSON.parse(row.payload).title+' · '+(row.date||'未指定日期')])];
   const expected=JSON.stringify(changed.map(({id,revision})=>({id,revision})));
   return {id,rows,fingerprint:await foodRevision(expected),persist:()=>saveScheduleEdits(db,id,changed.map(row=>({
    id:row.id,revision:row.revision,payload:row.payload,next:JSON.stringify({...JSON.parse(row.payload),done:action.done}),
   })))};
  }
  case 'mealPresetEdit': {
   if (action.create&&!action.entries) throw Error('请列出要加入新套餐的个人食物、份量和单位。');
   if (!action.create&&!action.rename&&!action.entries) throw Error('请提供新名称或完整的新食物清单。');
   const {results} = await db.prepare(`SELECT id,value,created_at FROM meal_presets
    WHERE lower(trim(json_extract(value,'$.name')))=lower(?) AND (? IS NULL OR id=?) LIMIT 6`)
    .bind(action.name,target&&!action.create?target.id:null,target&&!action.create?target.id:null).all<{id:string;value:string;created_at:string}>();
   if (action.create&&results.length) throw Error('已有同名套餐，请提供新名称或修改现有套餐。');
   const original=action.create?null:one(results,'套餐',row=>JSON.parse(row.value).name);
   const previous=original?mealPresetSchema.parse(JSON.parse(original.value)):null;
   const rows:Rows=[['套餐',action.name]];
   const entries=action.entries?await Promise.all(action.entries.map(async (item,index)=>{
    const {results}=await db.prepare("SELECT id,food FROM favorite_foods WHERE lower(trim(json_extract(food,'$.name')))=lower(?) ORDER BY id LIMIT 6")
     .bind(item.name).all<{id:string;food:string}>();
    const source=one(results,'个人食物',row=>JSON.parse(row.food).name);
    const raw=JSON.parse(source.food);
    const food=raw.version===1?foodDefinitionSchema.parse(raw):fromLegacy(raw);
    delete food.preparations;
    const factor=foodUnitFactor(food,item.unit);
    if (!factor) throw Error('无法换算「'+food.name+'」的 '+item.unit+'，请提供食物库已有的单位。');
    return {id:id.slice(0,-2)+index.toString(16).padStart(2,'0'),foodId:source.id,food,quantity:item.quantity*factor};
   })):previous?.entries??[];
   if (action.entries) rows.push(['食物清单',entries.map(entry=>entry.food.name+' '+entry.quantity+' '+entry.food.basis.unit).join('、')]);
   if (action.entries&&previous) rows.push(['影响','用上方清单替换现有 '+previous.entries.length+' 项食物']);
   if (action.rename) fields(rows,'名称',previous?.name??action.name,action.rename);
   const preset=mealPresetSchema.safeParse({name:action.rename??action.name,entries});
   if (!preset.success) throw Error('请核对套餐里食物份量与单位。');
   const expected=original?await foodRevision(original.value):null;
   const snapshot=await foodRevision(JSON.stringify([expected,preset.data]));
   return {id:original?.id??id,rows,fingerprint:snapshot,
    persist:request=>original?saveLibraryEdit(db,'meal_presets',id,original.id,original.value,JSON.stringify(preset.data),original.created_at):addPreset(requestForChange(request,'/api/meal-presets','POST',{id,...preset.data}))};
  }
  case 'mealNoteEdit': {
   const {results}=await db.prepare(`SELECT ${recordColumns} FROM records WHERE kind='meal' AND lower(trim(title))=lower(?)
    AND date=? AND (? IS NULL OR id=?) ORDER BY id LIMIT 6`)
    .bind(action.title,action.date,target?.id??null,target?.id??null).all<LifeRecord>();
   const row=one(results,'餐食',item=>item.title+' · '+item.date);
   const note=JSON.parse(row.detail).notes??'';
   const rows:Rows=[['餐食',row.title],['日期',row.date]];
   fields(rows,'备注',note,action.note);
   requireDifference(rows,2);
   const expected=await recordRevision(row);
   return {id:row.id,rows,fingerprint:expected,persist:request=>changeRecord(
    requestForChange(request,'/api/records/'+row.id,'PATCH',{expected,notes:action.note}),
    {params:Promise.resolve({id:row.id})},
   )};
  }
  case 'subscriptionPayment': {
   const due=action.dueDate??null;
   const {results}=await db.prepare(`SELECT ${financeSubscriptionColumns} FROM finance_subscriptions WHERE lower(trim(name))=lower(?)
    AND state='active' AND (? IS NULL OR due_date=?) AND (? IS NULL OR id=?) ORDER BY due_date,id LIMIT 6`)
    .bind(action.name,due,due,target?.id??null,target?.id??null).all<FinanceSubscription>();
   const sub=one(results,'正在续费的订阅',row=>row.dueDate);
   const {name,category,account,note}=sub;
   const amount=action.amount??sub.amount,currency=action.currency??sub.currency;
   const rows:Rows=[['订阅',name],['本次应扣款日',sub.dueDate],['实际扣款日',action.date],['入账金额',financeMoney(amount,currency)],
    ['影响','保存一笔已发生的扣款，并推进下次续费日期']];
   return {id:sub.id,rows,fingerprint:await foodRevision(JSON.stringify(sub)),persist:request=>saveFinance(assistantWrite(requestForChange(request,'/api/finance','POST',{
    action:'payment',id:sub.id,revision:sub.revision,writeId:id,
    data:{name,category,account,note,currency,amount,date:action.date,dueDate:sub.dueDate},
   }),id))};
  }
  case 'petProfileEdit':
  case 'petEventEdit': {
   const {results} = await db.prepare(`SELECT id,payload,revision,write_id FROM pet_profiles
    WHERE lower(trim(json_extract(payload,'$.name')))=lower(?) AND (? IS NULL OR id=?) ORDER BY id LIMIT 6`)
    .bind(action.petName,target?.id??null,target?.id??null).all<WriteRow & {payload:string}>();
   const row = one(results,'宠物档案',value=>JSON.parse(value.payload).name);
   const old = editablePetProfile(row.payload);
   if (!old) throw Error('暂时无法读取这份宠物档案。');
   const rows:Rows = [['宠物',old.name]];
   let next = old;
   if (action.kind==='petProfileEdit') {
    const data = petProfile.safeParse({...old,...action.changes});
    if (!data.success) throw Error('请核对档案，领养日期不能早于生日。');
    next = data.data;
    for (const [key,label] of [['name','名称'],['breed','品种'],['birthday','生日'],['adopted','领养日期'],['note','备注']] as const) {
     fields(rows,label,old[key],next[key]);
    }
    fields(rows,'性别',petSex[old.sex],petSex[next.sex]);
    requireDifference(rows,1);
   } else {
    if (!action.date&&!action.type&&!action.title) throw Error('请提供原照护的名称、类型或日期。');
    const matches = old.events.filter(event=>(!action.type||event.kind===action.type)&&(!action.date||action.date===event.date)&&
     (!action.title||exact(event.title||petEventKinds[event.kind],action.title)));
    const original = one(matches,'照护记录',event=>(event.title||petEventKinds[event.kind])+' · '+event.date);
    const event = {...original,...action.changes};
    rows.push(['照护',original.title||petEventKinds[original.kind]],['原日期',original.date]);
    fields(rows,'日期',original.date,event.date);
    fields(rows,'标题',original.title,event.title);
    fields(rows,'备注',original.note,event.note);
    requireDifference(rows,3);
    next = {...old,events:old.events.map(item=>item.id===original.id?event:item)};
   }
   return {id:row.id,rows,fingerprint:await foodRevision(String(row.revision)),
    persist:request=>saveOrganizer(requestForChange(request,'/api/life-organizer/pets','POST',{
     action:'save',id:row.id,revision:row.revision,writeId:id,data:next,
    }),{params:Promise.resolve({module:'pets'})})};
  }
  case 'albumVisibility':
  case 'albumOrder': {
   if (currentSpace()?.owner===false) throw Error('摄影专辑由站主管理。');
   const {settings,revision,raw} = await readPhotographySettings();
   const album = one(settings.series.filter(row=>exact(row.title,action.title)&&(!target||row.id===target.id)),'专辑',row=>row.title);
   if (!revision||!raw) throw Error('未找到已保存的摄影专辑。');
   const rows:Rows = [['摄影专辑',album.title]];
   let replacement = album;
   if (action.kind==='albumVisibility') {
    if (album.published===action.published) throw Error('专辑已经是指定的可见状态。');
    rows.push(['可见性',album.published?'公开 → 私有':'私有 → 公开'],
     ['内容',album.photoIds.length+' 张照片'+(album.videoId?'和一段视频':'')],['范围',action.published?'公开摄影页面':'从公开摄影页面撤下']);
    replacement={...album,published:action.published};
   } else {
    const source=action.photo.padStart(6,'0'),anchor=action.before.padStart(6,'0');
    if (source===anchor) throw Error('请选择两个不同的作品编号。');
    const {results}=await db.prepare("SELECT id,title FROM records WHERE kind='photo' AND title IN (?,?) AND id IN (SELECT value FROM json_each(?))")
     .bind(source,anchor,JSON.stringify(album.photoIds)).all<{id:string;title:string}>();
    const photo=one(results.filter(row=>row.title===source),'移动的作品',row=>row.title);
    const before=one(results.filter(row=>row.title===anchor),'定位作品',row=>row.title);
    const photoIds=album.photoIds.filter(id=>id!==photo.id);
    photoIds.splice(photoIds.indexOf(before.id),0,photo.id);
    fields(rows,'作品 '+source+' 的位置',album.photoIds.indexOf(photo.id)+1,photoIds.indexOf(photo.id)+1);
    requireDifference(rows,1);
    rows.push(['移动到','作品 '+anchor+' 之前']);
    replacement={...album,photoIds};
   }
   return {id:album.id,fingerprint:revision,rows,persist:()=>saveAlbumEdit(db,id,raw,settings,album,replacement)};
  }
  case 'photoEdit': {
   if (currentSpace()?.owner===false) throw Error('摄影作品由站主管理。');
   const {results}=await db.prepare(`SELECT ${recordColumns} FROM records WHERE kind='photo' AND title=? AND image_id IS NOT NULL
    AND (? IS NULL OR id=?) ORDER BY id LIMIT 6`).bind(action.number.padStart(6,'0'),target?.id??null,target?.id??null).all<LifeRecord>();
   const row=one(results,'摄影作品',item=>item.title+' · '+item.date);
   const {published,category,tags}=action.changes;
   if(category!==undefined||tags!==undefined)throw Error('摄影作品按专辑管理。可按作品编号修改公开状态，或在专辑里调整顺序。');
   if(published===undefined)throw Error('请指定作品要公开还是设为私有。');
   const rows:Rows=[['摄影作品编号',row.title],['拍摄日期',row.date]];
   fields(rows,'作品可见性',row.published?'公开':'私有',published?'公开':'私有');
   requireDifference(rows,2);
   const expected=await recordRevision(row);
   const visibility=Number(published);
   const after=await recordRevision({...row,published:visibility});
   return {id:row.id,rows,fingerprint:await foodRevision(JSON.stringify([expected,row.imageId,row.createdAt])),
    persist:()=>commitRecordEdit(db,id,row,row.status,row.detail,visibility,after)};
  }
  case 'sharedFoodCopy':
  case 'sharedFoodImport':
  case 'sharedFoodReview': {
   const catalog=env.SHARED_FOOD_DB, account=currentSpace()?.email;
   if (!catalog||!account) throw Error('共享食物库暂不可用。');
   const {results}=await catalog.prepare(`SELECT l.id,l.name,l.owner_email FROM shared_food_libraries l
    WHERE lower(trim(l.name))=lower(?) AND (l.owner_email=? OR (?=0 AND EXISTS (SELECT 1 FROM shared_food_members m
     WHERE m.library_id=l.id AND m.email=? AND m.status='approved'))) ORDER BY l.id LIMIT 6`)
    .bind(action.library,account,Number(action.kind==='sharedFoodReview'),account).all<{id:string;name:string;owner_email:string}>();
   const group=one(results,'可操作的共享库',value=>value.name);
   if (action.kind==='sharedFoodReview') {
    const email=action.email.toLowerCase();
    const member=await catalog.prepare('SELECT request_id,status FROM shared_food_members WHERE library_id=? AND email=?')
     .bind(group.id,email).first<{request_id:string;status:string}>();
    const sourceStatus=action.decision==='removed'?'approved':'pending';
    if (!member||member.status!==sourceStatus) throw Error('该成员不存在，或已处理这项成员申请。');
    const labels={approved:'批准加入',rejected:'拒绝加入',removed:'移除成员'} as const;
    const rows:Rows=[['共享库',group.name],['成员',email],['操作',labels[action.decision]]];
    return {id:group.id,rows,fingerprint:await foodRevision(JSON.stringify([email,member])),persist:request=>sharedFoodWrite(
     assistantWrite(requestForChange(request,'/api/shared-food-libraries','POST',{action:'review',id:group.id,requestId:member.request_id,status:action.decision}),id),
    )};
   }
   const preset=action.itemKind==='preset';
   const table=preset?'meal_presets':'favorite_foods',column=preset?'value':'food';
   if (action.kind==='sharedFoodImport') {
    const {results}=await catalog.prepare(`SELECT id,value,revision FROM shared_food_items WHERE library_id=? AND kind=?
     AND lower(trim(json_extract(value,'$.name')))=lower(?) LIMIT 6`)
     .bind(group.id,action.itemKind,action.name).all<{id:string;value:string;revision:string}>();
    const item=one(results,'共享条目',value=>JSON.parse(value.value).name);
    const content=JSON.parse(item.value);
    const checked=preset?mealPresetSchema.safeParse(content):foodDefinitionSchema.safeParse({...content,coverImageId:null});
    if (!checked.success) throw Error('此共享条目暂时无法复制。');
    const name=checked.data.name;
    if (await db.prepare(`SELECT id FROM ${table} WHERE lower(trim(json_extract(${column},'$.name')))=lower(?) LIMIT 1`).bind(name).first()) {
     throw Error('个人食物库里已有同名条目，请先核对现有记录。');
    }
    return {id:item.id,rows:[['共享库',group.name],['复制条目',name],['保存到','个人食物库']],
     fingerprint:await foodRevision(JSON.stringify([group.id,item.revision])),
     persist:async()=>{
      if (!await catalog.prepare(`SELECT i.id FROM shared_food_items i JOIN shared_food_libraries l ON l.id=i.library_id
       WHERE i.id=? AND i.revision=? AND (l.owner_email=? OR EXISTS(SELECT 1 FROM shared_food_members
        WHERE library_id=l.id AND email=? AND status='approved'))`).bind(item.id,item.revision,account,account).first()) return stale();
      const created=new Date().toISOString(),value=JSON.stringify(checked.data);
      const [inserted]=await db.batch([db.prepare(`INSERT INTO ${table} (id,${column},created_at) SELECT ?,?,?
       WHERE NOT EXISTS(SELECT 1 FROM ${table} WHERE lower(trim(json_extract(${column},'$.name')))=lower(?))
       AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND json_extract(result,'$.appliedAt') IS NULL)
       ON CONFLICT(id) DO NOTHING`).bind(id,value,created,name,id),applied(db,id,{before:{created,value}})]);
      return inserted.meta.changes||await db.prepare(`SELECT id FROM ${table} WHERE id=?`).bind(id).first()?ok():stale();
     }};
   }
   const {results:items}=await db.prepare(`SELECT id,${column} AS raw FROM ${table} WHERE lower(trim(json_extract(${column},'$.name')))=lower(?) LIMIT 6`)
    .bind(action.name).all<{id:string;raw:string}>();
   const item=one(items,preset?'个人套餐':'个人食物',value=>JSON.parse(value.raw).name);
   const expected=await foodRevision(item.raw);
   const rows:Rows=[['个人条目',JSON.parse(item.raw).name],['目标共享库',group.name],['可见范围','共享库内已获批准的成员'],
    ['共享内容',preset?'食物定义与组合':'食物定义与营养']];
   return {id:item.id,rows,fingerprint:await foodRevision(JSON.stringify([group.id,expected])),persist:request=>sharedFoodWrite(
    assistantWrite(requestForChange(request,'/api/shared-food-libraries','POST',{action:'copy',id:group.id,personalId:item.id,kind:action.itemKind,expected}),id),
   )};
  }
  case 'siteRemove': return prepareRecordRemoval(db,id,action,target);
 }
}

export async function reviewExpansion(db:D1Database,id:string,action:ExpansionAction) {
 try {
  const {id:targetId,fingerprint,rows,event,location,sharePreview} = await prepare(db,id,action);
  const target:RecordEditTarget = {id:targetId,version:{kind:'snapshot',before:fingerprint},rows,event,location,sharePreview};
  return {recordEditTarget:target};
 } catch (cause) {
  const message=cause instanceof Error?cause.message:'';
  return {answer:/^[\u4e00-\u9fff]/.test(message)?message:'暂时无法核对这条记录。',moduleNeedsDetails:true as const};
 }
}

export async function applyExpansion(db:D1Database,request:Request,draft:ModuleDraft & {action:ExpansionAction}) {
 const target = draft.recordEditTarget;
 if (target?.version.kind!=='snapshot') return stale();
 const {id,action} = draft;
 if (action.kind==='photoEdit'||action.kind==='albumVisibility'||action.kind==='albumOrder'||action.kind==='siteRemove'&&action.object==='photo') {
  const denied=await authorizeOwner(request,true);
  if (denied) return denied;
 }
 const table = action.kind==='journalEdit'?'journal_entries':action.kind==='possessionEdit'?'possessions':
  action.kind==='visitEdit'||action.kind==='visitAdd'?'travel_visits':
  action.kind==='petProfileEdit'||action.kind==='petEventEdit'?'pet_profiles':
  action.kind==='scheduleEdit'||action.kind==='scheduleOccurrence'?'schedule_entries':action.kind==='travelPlanOptions'?'travel_plans':null;
 if (table) {
  if (await db.prepare(`SELECT id FROM ${table} WHERE id=? AND write_id=?`).bind(target.id,id).first()) return ok();
 }
 if (action.kind==='workoutAdd') {
  const row=await readOpenGymProfile(db);
  if (row && (JSON.parse(row.state) as GymProfile).workouts.some(workout=>workout.id===id)) return ok();
 }
 if (action.kind==='taskBatchEdit'&&await db.prepare('SELECT id FROM schedule_entries WHERE write_id=? AND kind=\'task\' LIMIT 1').bind(id).first()) return ok();
 if (action.kind==='mealPresetEdit'&&action.create&&await db.prepare('SELECT id FROM meal_presets WHERE id=?').bind(id).first()) return ok();
 if (action.kind==='sharedFoodImport'&&await db.prepare(`SELECT id FROM ${action.itemKind==='preset'?'meal_presets':'favorite_foods'} WHERE id=?`).bind(id).first()) return ok();
 if (action.kind==='subscriptionPayment'&&await db.prepare('SELECT id FROM finance_entries WHERE id=? AND subscription_id=?').bind(id,target.id).first()) return ok();
 if (action.kind==='shareRevoke' && await db.prepare('SELECT id FROM daily_shares WHERE id=? AND revoked_at IS NOT NULL').bind(target.id).first()) return ok();
 if (action.kind==='dailyShare') {
  const prior = await db.prepare('SELECT id FROM daily_shares WHERE request_id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)')
   .bind(id,new Date().toISOString()).first<{id:string}>();
  if (prior) return Response.json(prior);
 }
 try {
  const prepared = await prepare(db,id,action,target);
  if (prepared.id!==target.id || prepared.fingerprint!==target.version.before) return stale();
  return await prepared.persist(request);
 } catch {
  return stale();
 }
}
