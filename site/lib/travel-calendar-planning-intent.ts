export const requestsCalendarPlanning=(question:string)=>/避开|不冲突|不重叠|结合|查一下|核对/.test(question)&&/日程|日历/.test(question);
export const carriesBookedStops=(question:string)=>/保留|沿用|带上/.test(question)&&/已订|预订|锁定|票券|机票|车票/.test(question);
