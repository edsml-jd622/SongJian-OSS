// SPDX-License-Identifier: AGPL-3.0-or-later
// Deliberately does not infer calories or write Apple Health observations.
export const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const dateOK = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0,10) === d;
export function validateState(s) {
 if (!isObject(s) || !['kg','lb'].includes(s.unit) || !Array.isArray(s.routines) || !Array.isArray(s.workouts)) throw Error('训练数据格式无效。');
 if (s.workouts.length > 10000 || s.routines.length > 1000 || (s.customEx?.length ?? 0) > 10000) throw Error('训练记录超过当前容量。');
 const unique = rows => rows.every(x => isObject(x) && typeof x.id === 'string' && x.id.length > 0 && x.id.length <= 200) && new Set(rows.map(x => x.id)).size === rows.length;
 if (!unique(s.workouts) || !unique(s.routines) || (s.customEx && (!Array.isArray(s.customEx) || !unique(s.customEx)))) throw Error('训练标识重复或无效。');
 for (const w of s.workouts) {
  if (!dateOK(w.d) || typeof w.name !== 'string' || w.name.length > 300 || !Number.isFinite(w.start) || !Number.isFinite(w.end) || w.start < 0 || w.end < w.start || !Array.isArray(w.entries) || w.entries.length > 200) throw Error('训练日期、起止时间或动作无效。');
  for (const e of w.entries) {
   if (!isObject(e) || typeof e.id !== 'string' || !Array.isArray(e.sets) || e.sets.length > 200) throw Error('训练组格式无效。');
   for (const row of e.sets) if (!isObject(row) || typeof row.done !== 'boolean' || ['w','r','sec','speed','dist'].some(k => row[k] != null && (!Number.isFinite(row[k]) || row[k] < 0))) throw Error('训练数值无效。');
  }
 }
 // Bound hostile recursive state before upstream stampPut walks it.
 const queue = [[s,0]]; let count=0;
 while (queue.length) { const [v,depth] = queue.pop(); if (++count > 300000 || depth > 32) throw Error('训练数据嵌套或容量无效。'); if (v && typeof v === 'object') for (const [k,item] of Object.entries(v)) { if (['__proto__','prototype','constructor'].includes(k)) throw Error('训练字段无效。'); queue.push([item,depth+1]); } }
 return s;
}
export function mirrorWorkout(w) {
 return { title: w.name.slice(0,100) || '训练', date: w.d, notes: typeof w.note === 'string' ? w.note.slice(0,5000) : '', minutes: Math.round((w.end-w.start)/60000), openGym: { id: w.id, version: 1 } };
}
export function calendarProjection(state,month){
 if(!state)return {available:false,plans:{},workouts:[]};
 const plans={};for(let day=1;day<=31;day++){const date=month+'-'+String(day).padStart(2,'0');if(!dateOK(date))continue;const weekday=new Date(date+'T12:00:00Z').getUTCDay(),override=state.dayPlan?.[date],ids=override==='rest'?[]:override?[override]:[].concat(state.week?.[weekday]??[]);const names=ids.map(id=>state.routines?.find(r=>r.id===id)?.name).filter(Boolean);if(names.length&&state.scheduleMode!=='rotation'&&!state.queue)plans[date]=names.join('、');}
 return {available:true,plans,workouts:state.workouts.filter(w=>w.d.startsWith(month+'-')).map(w=>({id:w.id,date:w.d,name:w.name,minutes:Math.round((w.end-w.start)/60000)}))};
}
const part = { 胸部:'chest',背部:'back',肩部:'shoulders',二头:'upper arms',三头:'upper arms',腿部:'upper legs',臀部:'upper legs',小腿:'lower legs',腹部:'waist',前臂:'lower arms' };
const equipment = { 杠铃:'barbell',哑铃:'dumbbell',壶铃:'kettlebell',绳索:'cable',固定器械:'leverage machine',史密斯机:'smith machine',弹力带:'band',自重:'body weight' };
export function migrateLegacy(documents, today, simpleRecords=[]) {
 const actions = new Map(), routines=[], workouts=[], links=[];
 const register = (id,a) => {
  const base='sj-'+id;let key=base;for(let n=2;actions.has(key)&&JSON.stringify(actions.get(key).songjianOriginal)!==JSON.stringify(a);n++)key=base+'-v'+n;
  if (!actions.has(key)) actions.set(key,{ id:key,n:a.name,bp:a.type==='strength'?(part[a.bodyPart]??'waist'):'cardio',eq:equipment[a.equipmentType]??a.equipment??'',tg:a.muscle||'other',sm:[],custom:true,assisted:a.measure==='assisted',desc:[a.loadLabel,a.notes].filter(Boolean).join('；'),songjianOriginal:a });
  return key;
 };
 const config = e => ({ id:register(e.actionId,e.action),sets:Math.max(1,e.sets.filter(s=>!s.warmup).length),prog:'off',dbLoad:'as',assisted:e.action.measure==='assisted',sec:e.sets.find(s=>!s.warmup)?.seconds??0,min:(e.sets.find(s=>!s.warmup)?.seconds??0)/60,reps:e.sets.find(s=>!s.warmup)?.reps??8,weight:e.sets.find(s=>!s.warmup)?.weight??0,restSec:e.rest,mode:e.action.type!=='strength'?'cardio':e.action.measure==='duration'?'time':'reps',bw:e.action.measure==='bodyweight',songjianGrowth:e.growth });
 for (const d of documents) {
  if (d.kind==='action') register(d.id,d.value);
  if (d.kind==='template') routines.push({ id:'sj-'+d.id,name:d.value.name,emoji:'barbell',ex:d.value.exercises.map(config) });
  if (d.kind==='session' && d.value.state==='active') throw Error('请先在原训练界面完成或放弃正在进行的训练，再导入。');
  if (d.kind==='session' && d.value.state==='completed') {
   const v=d.value, id='sj-'+d.id;
   workouts.push({id,d:v.date,start:Date.parse(v.startedAt),end:Date.parse(v.endedAt),name:v.name,routineId:v.templateId?'sj-'+v.templateId:null,routineIds:v.templateId?['sj-'+v.templateId]:[],prs:[],note:v.notes,
    entries:v.exercises.map(e=>({id:register(e.actionId,e.action),target:config(e),mode:e.action.type!=='strength'?'cardio':e.action.measure==='duration'?'time':'reps',assisted:e.action.measure==='assisted',bw:e.action.measure==='bodyweight',note:e.notes,sets:e.sets.map(s=>({w:s.weight,r:s.reps,sec:s.seconds,mode:e.action.type!=='strength'?'cardio':e.action.measure==='duration'?'time':'reps',...(e.action.type!=='strength'?{min:s.seconds===null?null:s.seconds/60,dist:s.distance,speed:s.distance!==null&&s.seconds>0?s.distance*3600/s.seconds:null}:{}),done:s.done,...(s.warmup?{warmup:true,phase:'warmup'}:{}),...(s.excludeGrowth?{noProg:true}:{})}))})),songjianOriginalId:d.id});
   links.push({workoutId:id,recordId:d.id});
  }
 }
 // Early free-form records have no exercise/heart-rate observations or actual
 // start time. Preserve that precision explicitly instead of inventing sets.
 for(const record of simpleRecords){
  if(record.status!=='已完成')continue;
  const detail=typeof record.detail==='string'?JSON.parse(record.detail):record.detail;
  if(detail.training||detail.openGym)continue;
  if(!dateOK(record.date)||!Number.isFinite(detail.minutes??0)||(detail.minutes??0)<0)throw Error('早期训练日期或时长无效，请先核对。');
  const id='sj-record-'+record.id,start=Date.parse(record.date+'T00:00:00Z');
  workouts.push({id,d:record.date,start,end:start+(detail.minutes??0)*60000,name:record.title,entries:[],prs:[],note:[detail.notes,'旧记录仅提供日期与时长，兼容时间不代表真实训练起止时刻。'].filter(Boolean).join('\n'),songjianTimePrecision:'date-duration',songjianOriginalRecord:{...record,detail},...(Number.isFinite(detail.energyKcal)&&detail.energyKcal>=0?{calories:detail.energyKcal,songjianEnergySource:'manual'}:{})});
  links.push({workoutId:id,recordId:record.id});
 }
 const schedules=documents.filter(d=>d.kind==='schedule'&&d.value.effectiveFrom<=today).sort((a,b)=>b.value.effectiveFrom.localeCompare(a.value.effectiveFrom));
 const week={};
 if(schedules[0]) schedules[0].value.days.forEach((id,i)=>{
  if(!id)return; const snapshot=schedules[0].value.templates[id]; if(!snapshot)return;
  const key='sj-schedule-'+schedules[0].id+'-'+id;
  if(!routines.some(r=>r.id===key))routines.push({id:key,name:snapshot.name,emoji:'barbell',ex:snapshot.exercises.map(config)});
  week[(i+1)%7]=key;
 });
 const state={unit:'kg',lang:'zh',theme:'light',restSec:90,bodyweight:[],routines,workouts,week,dayPlan:{},customEx:[...actions.values()],active:null,modules:{health:false,watch:false,coach:false},songjianLegacy:{version:1,documentIds:documents.map(d=>d.id)}};
 return {state:validateState(state),links,summary:{actions:actions.size,routines:routines.length,workouts:workouts.length,simpleRecords:links.filter(x=>x.workoutId.startsWith('sj-record-')).length,discardedWorkouts:documents.filter(d=>d.kind==='session'&&d.value.state==='discarded').length,schedules:schedules.length,futureSchedules:documents.filter(d=>d.kind==='schedule'&&d.value.effectiveFrom>today).length}};
}
