import { z } from 'zod';
import { financeDate } from './finance';

export const organizerId = z.string().uuid();
const text = (max: number) => z.string().trim().max(max);
const date = z.union([z.literal(''), financeDate]);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).or(z.literal(''));
export const petSpecies = { cat:'猫', dog:'狗', rabbit:'兔子', bird:'鸟', other:'其他' } as const;
export const petSex = { unknown:'未填写', female:'雌性', male:'雄性' } as const;
export const petEventKinds = { deworming:'驱虫', vaccination:'疫苗', vet:'就诊', other:'自定义' } as const;
export const petEventStatuses = { planned:'计划中', done:'已完成' } as const;
export const petEvent = z.object({
 id:organizerId, kind:z.enum(['deworming','vaccination','vet','other']),
 status:z.enum(['planned','done']), date:financeDate, title:text(100), note:text(500),
}).strict().refine(event=>event.kind!=='other'||!!event.title,{path:['title']});
export type PetEvent = z.infer<typeof petEvent>;
export const petEventLimit = 200;
const petEvents = z.array(petEvent).max(petEventLimit)
 .refine(events=>new Set(events.map(event=>event.id)).size===events.length);
const petFields = z.object({
 name:text(100).min(1), species:z.enum(['cat','dog','rabbit','bird','other']),
 breed:text(100), sex:z.enum(['unknown','female','male']), birthday:date, adopted:date,
 note:text(1500),
}).strict();
const petDatesValid = (pet:z.infer<typeof petFields>)=>!pet.birthday||!pet.adopted||pet.birthday<=pet.adopted;
export const petProfile = petFields.extend({events:petEvents}).refine(petDatesValid,{path:['adopted']});
export const legacyPetProfile = petFields.extend({dewormedOn:date.default(''),dewormDue:date.default('')})
 .refine(petDatesValid,{path:['adopted']})
 .refine(pet=>!pet.dewormedOn || !pet.dewormDue || pet.dewormedOn<=pet.dewormDue,{path:['dewormDue']});
export type PetProfile = z.infer<typeof petProfile> & {id:string;revision:number;hasPhoto:boolean};

export function readPetEvents(profile:{events?:PetEvent[];dewormedOn?:string;dewormDue?:string}):PetEvent[] {
 if(profile.events) return profile.events;
 const legacy = [
  {id:'00000000-0000-4000-8000-000000000001',status:'done',date:profile.dewormedOn},
  {id:'00000000-0000-4000-8000-000000000002',status:'planned',date:profile.dewormDue},
 ] as const;
 return legacy.flatMap(({date,...event})=>date?[{...event,date,kind:'deworming',title:'',note:''}]:[]);
}
export const repeatLabels = { none:'不重复', weekly:'每周', monthly:'每月' } as const;
export const scheduleFields = z.object({
 title:text(120).min(1), kind:z.enum(['event','task']), date,
 start:time, end:time, repeat:z.enum(['none','weekly','monthly']),
 place:text(240), note:text(1500), done:z.boolean(),
 completedDates:z.array(financeDate).max(3000).optional(),
 skippedDates:z.array(financeDate).max(700).optional(),
}).strict().refine(event => {
 if(event.kind==='task')return !event.start&&!event.end&&!event.skippedDates?.length&&(event.repeat==='none'?!event.completedDates?.length:!!event.date&&!event.done);
 if(event.completedDates?.length)return false;
 return !!event.date && !event.done && (!event.end || (!!event.start && event.end>=event.start));
});
export const scheduleTiming = z.object({
 date:financeDate.refine(value=>value>='1001-01-01'&&value<='9998-12-31'),start:time,end:time,
}).strict();
export type ScheduleInput = z.infer<typeof scheduleFields>;
export type ScheduleEntry = ScheduleInput & {id:string;revision:number};
export type ScheduleDue = {id:string;date:string;title:string;source:'subscriptions'|'possessions';kind:string};
export type ScheduleData = {entries:ScheduleEntry[];due:ScheduleDue[]};

export function daysFrom(start: string, count: number) {
 const first = Date.parse(start+'T00:00:00Z');
 return Array.from({length:count},(_,index)=>new Date(first+index*86400000).toISOString().slice(0,10));
}
export function monthGrid(month: string) {
 const first = new Date(month+'-01T00:00:00Z');
 const onMonday = (first.getUTCDay()+6)%7;
 first.setUTCDate(1-onMonday);
 return daysFrom(first.toISOString().slice(0,10),42);
}
export function occursOn(entry: ScheduleEntry, date: string) {
 if(!entry.date || entry.date>date) return false;
 if(entry.skippedDates?.includes(date)) return false;
 if(entry.repeat==='none') return entry.date===date;
 const today=Date.parse(date+'T00:00:00Z');
 if(entry.repeat==='weekly') return (today-Date.parse(entry.date+'T00:00:00Z'))%604800000===0;
 const endOfMonth = new Date(today);
 endOfMonth.setUTCMonth(endOfMonth.getUTCMonth()+1,0);
 return Number(date.slice(8))===Math.min(Number(entry.date.slice(8)),endOfMonth.getUTCDate());
}

export function taskDay(row:ScheduleEntry,day:string){
 if(row.repeat==='none')return row.date;
 const start=day<row.date?row.date:day;
 return daysFrom(start,33).find(date=>occursOn(row,date))??row.date;
}
export function taskChecked(row:ScheduleInput,day:string){
 return row.repeat==='none'?row.done:!!row.completedDates?.includes(day);
}
export function changeTaskDay(row:ScheduleEntry,day:string,done:boolean){
 if(row.repeat==='none')return {done};
 if(!occursOn(row,day))throw Error('请选择待办发生的日期。');
 const completed=new Set(row.completedDates);
 if(done)completed.add(day);else completed.delete(day);
 return {done:false,completedDates:[...completed].sort()};
}
