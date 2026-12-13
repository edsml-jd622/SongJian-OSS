'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { repeatLabels, type ScheduleInput } from '@/lib/life-organizer';

type TimingProps={data:ScheduleInput;change:(fields:Partial<ScheduleInput>)=>void};
export function ScheduleTimingFields({data,change}:TimingProps) {
 return <>
   <label><LabelI18n text={"日期"}/><input type="date" min="1001-01-01" max="9998-12-31" required={data.kind==='event'||data.repeat!=='none'} value={data.date} onChange={event=>change({date:event.target.value})}/></label>
   {data.kind==='event'&&<>
    <div className="organizer-form-row">
     <label><LabelI18n text={"开始时间"}/><input type="time" value={data.start} onChange={event=>change({start:event.target.value})}/></label>
     <label><LabelI18n text={"结束时间"}/><input type="time" value={data.end} onChange={event=>change({end:event.target.value})}/></label>
    </div>
   </>}
 </>;
}

export default function ScheduleFields({data,change,defaultDate='',autoFocus=false,existing=false}:{
 data:ScheduleInput;change:(fields:Partial<ScheduleInput>)=>void;defaultDate?:string;autoFocus?:boolean;existing?:boolean;
}) {
 return <>
   <label><LabelI18n text={"标题"}/><input required autoFocus={autoFocus} maxLength={120} value={data.title} onChange={event=>change({title:event.target.value})}/></label>
   <label><LabelI18n text={"类型"}/><ControlI18n as="select" aria-label="类型" value={data.kind} onChange={event=>change(event.target.value==='task'?
    {kind:'task',start:'',end:'',repeat:'none'}:{kind:'event',date:data.date||defaultDate,done:false,completedDates:undefined})}><option value="event"><LabelI18n text={"日程"}/></option><option value="task"><LabelI18n text={"待办"}/></option></ControlI18n></label>
   <ScheduleTimingFields data={data} change={change}/>
   <>
    <label><LabelI18n text={"重复"}/><ControlI18n as="select" aria-label="重复" value={data.repeat} onChange={event=>change({repeat:event.target.value as ScheduleInput['repeat'],done:false,completedDates:undefined})}>
     {Object.entries(repeatLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </ControlI18n></label>
    {data.repeat!=='none'&&existing&&<small><LabelI18n text={"编辑会应用到整个重复安排。"}/></small>}
   </>
   <label><LabelI18n text={"地点"}/><input maxLength={240} value={data.place} onChange={event=>change({place:event.target.value})}/></label>
   <label><LabelI18n text={"备注"}/><textarea rows={3} maxLength={1500} value={data.note} onChange={event=>change({note:event.target.value})}/></label>
 </>;
}
