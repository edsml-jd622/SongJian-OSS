import { financeDate } from './finance';
import { occursOn } from './life-organizer';
import { readScheduleEvents } from './life-organizer-data';
import { shiftMealDate } from './meal-diary';
import { scheduleTimesOverlap } from './schedule-conflicts';
import { getTravelPlan } from './travel-plan-data';
import { travelPlan, type Plan, type PlanStop } from './travel-plan';

export type TravelPlanning = {dates:string[]; source?:{tripId:string;revision:number}};
export { carriesBookedStops, requestsCalendarPlanning } from './travel-calendar-planning-intent';

export function travelWindow(question:string){
 const dates=[...question.matchAll(/\b(\d{4}-\d\d-\d\d)\b/g)].map(match=>match[1]);
 if(!dates.length) return null;
 if(dates.some(date=>!financeDate.safeParse(date).success)||dates.length>2) throw Error('请提供有效的起止日期，例如 2026-12-10 至 2026-12-14。');
 const duration=question.match(/(?<![第\d一二三四五六七八九十两])(\d{1,2}|十[一二三四]?|[一二三四五六七八九两])\s*天/)?.[1];
 const digits='一二三四五六七八九';
 const length=!duration?null:/^\d/.test(duration)?Number(duration):duration==='两'?2:
  duration.startsWith('十')?10+(duration[1]?digits.indexOf(duration[1])+1:0):digits.indexOf(duration)+1;
 if(!dates[1]&&!length) return null;
 const end=dates[1]??shiftMealDate(dates[0],length!-1);
 const count=Math.round((Date.parse(end)-Date.parse(dates[0]))/86400000)+1;
 if(count<1||count>14||length!==null&&length!==count) throw Error('起止日期和天数需要一致，每份行程最多 14 天。');
 return Array.from({length:count},(_,index)=>shiftMealDate(dates[0],index));
}

export async function checkedSource(db:D1Database,planning:TravelPlanning){
 if(!planning.source) return null;
 const source=await getTravelPlan(db,planning.source.tripId);
 if(!source||source.revision!==planning.source.revision) throw Error('原行程已更新，请重新打开后再规划。');
 if(source.days.some(day=>day.stops.some(stop=>stop.locked)&&(!day.date||!planning.dates.includes(day.date)))) {
  throw Error('新行程日期需要包含原计划中已锁定的安排。');
 }
 return source;
}

type Clock={start:string;end:string};
const minutes=(clock:string)=>Number(clock.slice(0,2))*60+Number(clock.slice(3,5));
const time=(minute:number)=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');

function tentativelyMove(stop:PlanStop, occupied:Clock[]):PlanStop {
 if(stop.kind==='note'||!stop.start||!occupied.some(block=>scheduleTimesOverlap(block,stop))) return stop;
 const duration=stop.end?minutes(stop.end)-minutes(stop.start):0;
 const flexible=stop.kind==='place'||stop.kind==='meal';
 if(flexible&&!stop.arriveBy&&duration>=0&&!occupied.some(block=>!block.start)){
  for(let start=minutes(stop.start)+15;start+duration<=22*60;start+=15){
   const slot={start:time(start),end:stop.end?time(start+duration):''};
   if(!occupied.some(block=>scheduleTimesOverlap(block,slot))){
    return {...stop,...slot,note:('为避开站内日程或已锁定安排，建议从 '+stop.start+' 移至 '+slot.start+'。请核对开放时间和交通。\n'+stop.note).slice(0,1500)};
   }
  }
 }
 return {...stop,start:'',end:'',timeNeedsReview:true,
  note:('原建议 '+stop.start+(stop.end?'–'+stop.end:'')+' 与现有安排重叠，时间待你确认。\n'+stop.note).slice(0,1500)};
}

export async function alignTravelWithCalendar(db:D1Database,plan:Plan,planning:TravelPlanning){
 const source=await checkedSource(db,planning);
 if(plan.days.length!==planning.dates.length) throw Error('生成的天数和请求不一致。');
 const events=await readScheduleEvents(db,planning.dates[0],planning.dates.at(-1)!);
 let moved=0,pending=0,lockedCount=0;
 const days=plan.days.map((day,index)=>{
  const date=planning.dates[index];
  const original=source?.days.find(item=>item.date===date);
  const locked=(original?.stops??[]).filter(stop=>stop.locked).map(stop=>({...stop,
   ticketSource:stop.ticketSource??source!.id,
  }));
  const occupied:Clock[]=[...events.filter(event=>occursOn(event,date)),...locked];
  lockedCount+=locked.length;
  const planned=day.stops.filter(stop=>!locked.some(item=>item.title===stop.title||!!item.start&&item.start===stop.start&&
    item.kind===stop.kind&&!!item.address&&item.address===stop.address)).slice(0,30-locked.length);
  const stops=[...locked,...planned.map((stop,index)=>{
   const next=tentativelyMove(stop,[...occupied,...planned.slice(index+1).filter(item=>!!item.start)]);
   if(next.timeNeedsReview) pending++;
   else if(next.start!==stop.start) moved++;
   if(next.start&&next.kind!=='note') occupied.push(next);
   return next;
  })].sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99'));
  return {...day,date,stops};
 });
 return travelPlan.parse({...plan,days,calendarReviewed:{moved,pending,locked:lockedCount,reference:planning.source}});
}

export function retainsLinkedStops(previous:Plan,next:Plan){
 return previous.days.every(day=>day.stops.every(stop=>!stop.ticketSource||
  next.days.some(other=>other.date===day.date&&other.stops.some(item=>item.id===stop.id&&
   item.locked&&JSON.stringify(item)===JSON.stringify(stop)))));
}

