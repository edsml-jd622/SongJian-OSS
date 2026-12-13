type Clock = {start:string;end:string};
export type ScheduleConflict = Clock & {id:string;title:string};
export type ScheduleConflicts = {count:number;rows:ScheduleConflict[];signature:string};

// Timed blocks that meet at the endpoint leave time for the next entry.
export function scheduleTimesOverlap(a:Clock,b:Clock) {
 if (!a.start||!b.start) return true;
 const aEnd=a.end||a.start,bEnd=b.end||b.start;
 if (aEnd===a.start&&bEnd===b.start) return a.start===b.start;
 if (aEnd===a.start) return b.start<=a.start&&a.start<bEnd;
 if (bEnd===b.start) return a.start<=b.start&&b.start<aEnd;
 return a.start<bEnd&&b.start<aEnd;
}
