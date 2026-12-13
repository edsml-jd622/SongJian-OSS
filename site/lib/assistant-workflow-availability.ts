import { daysFrom, occursOn } from './life-organizer';
import { readScheduleEvents } from './life-organizer-data';
import { scheduleTimesOverlap } from './schedule-conflicts';

export type WorkflowSlot = { date:string; start:string; end:string };
export type AvailabilityInput = { from:string; to:string; start:string; end:string; minutes:number };
export const workflowClockMinutes = (value:string) => Number(value.slice(0,2))*60+Number(value.slice(3));
const time = (minutes:number) => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');

export async function workflowAvailability(db:D1Database,{from,to,start,end,minutes}:AvailabilityInput):Promise<WorkflowSlot[]> {
 const dates=daysFrom(from,(Date.parse(to)-Date.parse(from))/86400000+1);
 const rows=await readScheduleEvents(db,from,to);
 const slots:WorkflowSlot[]=[];
 const endMinutes=workflowClockMinutes(end);
 for (const date of dates) {
  const occupied=rows.filter(row=>occursOn(row,date));
  for(let offset=workflowClockMinutes(start);offset+minutes<=endMinutes;offset+=15) {
   const slot={date,start:time(offset),end:time(offset+minutes)};
   if (occupied.some(event=>scheduleTimesOverlap(event,slot))) continue;
   slots.push(slot);
   if(slots.length===10) return slots;
  }
 }
 return slots;
}
