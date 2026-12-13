'use client';
import {useDays} from './meal-days';
import { useRef } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpRight, Utensils } from 'lucide-react';
import { UiText, LocalizedControl, useLanguage } from './language';
import { calendarPeriod, summarizeDay, recordDetail } from '@/lib/dashboard';
import { deviceToday, shiftMealDate } from '@/lib/meal-diary';
import { foodFormat } from './food-ui';
import type { LifeRecord } from '@/lib/record';
const calorieFormat=(value:number)=>String(Math.round(value));

export default function MealCalendar({records,date,loading,onDate,onOpen}:{records:LifeRecord[];date:string;loading:boolean;onDate:(date:string)=>void;onOpen:()=>void}) {
 const {language}=useLanguage(),grid=useRef<HTMLDivElement>(null),today=deviceToday();
 const bounds=calendarPeriod(date,'月',0),count=Number(bounds.end.slice(8)),leading=(new Date(bounds.start+'T00:00:00Z').getUTCDay()+6)%7;
 const {days:states}=useDays(bounds.start,bounds.end,JSON.stringify(records.filter(r=>r.kind==='meal').map(r=>[r.id,r.date])));
 const label=(date:string)=>{const d=states.find(day=>day.date===date);return d?.unknown?'自由饮食':d?.mode==='fast'?'全天禁食':''};
 const meals=records.filter(record=>record.kind==='meal'&&record.status!=='计划中');
 const monthDays=Array.from({length:count},(_,index)=>{const value=bounds.start.slice(0,8)+String(index+1).padStart(2,'0');return {date:value,meals:meals.filter(record=>record.date===value),summary:summarizeDay(meals,value)};});
 const current=monthDays.find(day=>day.date===date)!,summary=current.summary;
 const recordedDays=monthDays.filter(day=>day.meals.length).length;
 const title=new Intl.DateTimeFormat(language==='en'?'en-GB':'zh-CN',{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(bounds.start+'T00:00:00Z'));
 function move(amount:number){const next=calendarPeriod(date,'月',amount),day=Math.min(Number(date.slice(8)),Number(next.end.slice(8)));onDate(next.start.slice(0,8)+String(day).padStart(2,'0'));}
 function choose(value:string){onDate(value);}
 return <section className="meal-calendar-page" aria-busy={loading}>
  <div className="meal-calendar-toolbar"><div className="period-navigation"><LocalizedControl as="button" className="icon-button" aria-label="上个月" onClick={()=>move(-1)}><ChevronLeft size={20}/></LocalizedControl><h2 aria-live="polite">{title}</h2><LocalizedControl as="button" className="icon-button" aria-label="下个月" onClick={()=>move(1)}><ChevronRight size={20}/></LocalizedControl></div><button type="button" className="secondary" onClick={()=>choose(today)}><UiText text="返回今天"/></button></div>
  <div className="meal-month-panel"><div className="meal-month-weekdays">{['周一','周二','周三','周四','周五','周六','周日'].map(day=><span key={day}><UiText text={day}/></span>)}</div>
   <div className="meal-month-grid" ref={grid} onKeyDown={event=>{
    const target=event.target as HTMLElement;if(!target.matches('button[data-date]'))return;
    const offset=({ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7} as Record<string,number>)[event.key];if(offset===undefined)return;
    event.preventDefault();const next=shiftMealDate(target.dataset.date!,offset);choose(next);requestAnimationFrame(()=>grid.current?.querySelector<HTMLButtonElement>('button[data-date="'+next+'"]')?.focus());
   }}>{Array.from({length:leading},(_,index)=><span className="meal-month-blank" key={'before'+index} aria-hidden="true"/>)}{monthDays.map(day=><LocalizedControl as="button" type="button" key={day.date} data-date={day.date} aria-pressed={day.date===date} aria-current={day.date===today?'date':undefined} aria-label={day.date+' · '+(loading?'正在加载餐食…':label(day.date)|| (day.meals.length?day.meals.length+' 餐 · '+(day.summary.intake===null?'营养待补全':calorieFormat(day.summary.intake)+' kcal'):'尚未记录'))} onClick={()=>choose(day.date)}><span className="meal-month-day">{Number(day.date.slice(8))}</span><span className="meal-month-intake">{loading?'—':label(day.date)?<UiText text={label(day.date)==='自由饮食'?'自由':'禁食'}/>:day.summary.intake===null?'':calorieFormat(day.summary.intake)}{!loading&&!label(day.date)&&day.summary.intake!==null&&<small> kcal</small>}</span><span className={'meal-month-marker '+(day.meals.length?'has-records':'')}>{!loading&&day.meals.length>0?<><i/>{day.meals.length}<UiText text="餐"/></>:null}</span></LocalizedControl>)}{Array.from({length:(7-(leading+count)%7)%7},(_,index)=><span className="meal-month-blank" key={'after'+index} aria-hidden="true"/>)}</div>
   <p className="meal-month-note"><span>{loading?'—':recordedDays} <UiText text="天有记录"/></span><span><UiText text="自由饮食"/> {states.filter(d=>d.unknown).length} <UiText text="天"/></span></p>
  </div>
  <section className="meal-calendar-detail"><header><div><h3>{date}{date===today&&<small><UiText text="今天"/></small>}</h3><p><UiText text={loading?'正在加载餐食…':label(date)?label(date):current.meals.length?current.meals.length+' 餐已记录':'当日尚无摄入记录'}/></p></div><button type="button" className="quiet" onClick={onOpen}><UiText text="查看当日饮食"/><ArrowUpRight size={16}/></button></header>
   <div className="meal-statistics-summary">{([summary.intake,summary.protein,summary.carbs,summary.fat] as const).map((value,index)=><article key={index}><small><UiText text={[label(date)==='自由饮食'?'已记部分':'当日摄入','蛋白质','碳水','脂肪'][index]}/></small><strong>{loading?'—':label(date)==='全天禁食'?'0':summary.intake===null?'—':index===0?calorieFormat(value??0):foodFormat(value??0)}<small>{index===0?' kcal':' g'}</small></strong></article>)}</div>
   {!loading&&current.meals.length>0&&<div className="meal-calendar-meals">{current.meals.map(record=>{const total=record.status==='已完成'?recordDetail(record).analysis:null;return <button type="button" key={record.id} onClick={onOpen}><Utensils size={18}/><span><b>{record.title}</b><small><UiText text={total?calorieFormat(total.calories_kcal)+' kcal':record.status==='已完成'?'营养待补全':record.status}/></small></span><ArrowUpRight size={16}/></button>;})}</div>}
  </section>
 </section>;
}
