'use client';
import {Count} from './studio-motion';
import { UiText, LocalizedControl, useLanguage } from '@/components/language';
import TrainingCalendar from './training-calendar';
import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, Flame, Utensils, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import type { LifeRecord } from '@/lib/record';
import { mediaKind } from '@/lib/media-library';
import {useDays} from './meal-days';
import { calendarPeriod,periodTrend, summarizeDay, energySegments, trendFocus, nearestMeasured, type TrendPeriod } from '@/lib/dashboard';
import { Tabs, MotionSurface } from './motion';
import LifeTimeline from './life-timeline';
const format=(value:number|null)=>value===null?'—':Math.round(value).toLocaleString('zh-CN');
export default function OverviewBoard({records,date,loading,onOpen}:{records:LifeRecord[];date:string;loading:boolean;onOpen:(id:string)=>void}) {
 const { language } = useLanguage();
 const [mode,setMode]=useState('今日预览'),[period,setPeriod]=useState<TrendPeriod>('月'),[offset,setOffset]=useState(0),[selected,setSelected]=useState<number|null>(null);
 useEffect(()=>{
  if(new URLSearchParams(window.location.search).get('overviewTab')==='timeline')setMode('生活时间线');
 },[]);
 function changeMode(value: string){
  setMode(value);
  const url=new URL(window.location.href);
  if(value==='生活时间线')url.searchParams.set('overviewTab','timeline');
  else url.searchParams.delete('overviewTab');
  window.history.replaceState(window.history.state,'',url);
 }
 const bounds=calendarPeriod(date,period,offset),trends=mode==='长期趋势';
 const {days:coverage,error:coverageError}=useDays(trends?bounds.start:date,trends?bounds.end:date,JSON.stringify(records.filter(r=>r.kind==='meal').map(r=>[r.id,r.date,r.status,r.detail])));
 const confirmed=new Map(coverage.filter(d=>d.complete&&d.total&&d.date<=date).map(d=>[d.date,d.total!.calories_kcal]));
 const status=coverage.find(d=>d.date===date);
 const today=summarizeDay(records,date), trend=periodTrend(records,date,period,offset,confirmed), points=trend.points;
 const focus=trendFocus(points), latest=focus.measured[focus.measured.length-1];
 const active=selected??(latest??points.length-1), chosen=points[Math.min(active,points.length-1)];
 const currentDay=period!=='年'&&chosen.date===date;
 const max=Math.max(500,...points.flatMap(p=>[p.intake??0,p.burn??0]));
 const ceiling=Math.ceil((max*1.15)/500)*500,width=600,height=264,left=70,right=32,top=30,bottom=36;
 const x=(i:number)=>left+(i-focus.start)*(width-left-right)/Math.max(1,focus.end-focus.start), y=(value:number)=>height-bottom-value/ceiling*(height-top-bottom);
 const average=(key:'intake'|'burn')=>trend.averages[key];
 const label=(i:number)=>period==='年'?(language==='en'?new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2000,i,1))):`${i+1}月`):`${Number(points[i].date.slice(5,7))}/${Number(points[i].date.slice(8))}`;
 const ticks=focus.measured.length>1&&focus.measured.length<=6?focus.measured:Array.from(new Set(Array.from({length:5},(_,i)=>Math.round(focus.start+(focus.end-focus.start)*i/4))));
 const title=period==='年'?`${trend.start.slice(0,4)}年`:period==='月'?`${trend.start.slice(0,4)}年${Number(trend.start.slice(5,7))}月`:`${trend.start.slice(5).replace('-','/')} — ${trend.end.slice(5).replace('-','/')}`;
 const move=(amount:number)=>{setOffset(v=>v+amount);setSelected(null);};
 const pick=(event:React.PointerEvent<SVGSVGElement>)=>{if(!focus.measured.length)return;const bounds=event.currentTarget.getBoundingClientRect();const scale=Math.min(bounds.width/width,bounds.height/height);const inset=(bounds.width-width*scale)/2;const chartX=(event.clientX-bounds.left-inset)/scale;const index=focus.start+(chartX-left)/(width-left-right)*(focus.end-focus.start);setSelected(nearestMeasured(focus.measured,index));};
 return <LocalizedControl as="section" className="board-panel unified-board" aria-label="生活看板" aria-busy={loading}>
  <div className="board-mode"><Tabs items={['今日预览','长期趋势','生活时间线']} value={mode} onChange={changeMode}/></div>
  <MotionSurface value={mode} order={mode==='今日预览'?0:mode==='长期趋势'?1:2}>
   {mode==='生活时间线'?<LifeTimeline date={date}/>:mode==='长期趋势'?<div className="trend-view">{coverageError&&<p role="alert">{coverageError}</p>}
    <div className="trend-toolbar"><div className="period-tabs"><Tabs items={['周','月','季','年']} value={period} onChange={v=>{setPeriod(v as TrendPeriod);setOffset(0);setSelected(null);}}/></div>
    <div className="period-navigation"><LocalizedControl as="button" aria-label="上一周期" onClick={()=>move(-1)}><ChevronLeft size={19}/></LocalizedControl><span>{title}</span><LocalizedControl as="button" aria-label="下一周期" disabled={offset===0} onClick={()=>move(1)}><ChevronRight size={19}/></LocalizedControl></div></div>
    <div className="trend-summary"><div><span><i className="intake-dot"/><UiText text="完整日均摄入"/></span><b>{loading?'—':format(average('intake'))}<small> kcal</small></b></div><div><span><i className="burn-dot"/><UiText text="日均运动消耗"/></span>{average('burn')===null?<button className="burn-missing" onClick={()=>onOpen('fitness')}><UiText text="未记录"/><ArrowUpRight size={13}/></button>:<b>{format(average('burn'))}<small> kcal</small></b>}</div></div>
    <LocalizedControl as="div" className="trend-chart interactive-chart" role="group" aria-label="摄入与运动消耗折线图，点击或触摸查看，左右方向键切换日期" tabIndex={0} onKeyDown={e=>{if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&focus.measured.length){e.preventDefault();const position=focus.measured.indexOf(active);setSelected(focus.measured[Math.max(0,Math.min(focus.measured.length-1,position+(e.key==='ArrowLeft'?-1:1)))]);}}}>
     <LocalizedControl as="svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}摄入与运动消耗，虚线表示跨越缺少记录的日期`} onPointerDown={pick} onPointerMove={e=>{if(e.pointerType==='mouse')pick(e);}}>
      {[0,1,2,3,4].map(i=>{const v=ceiling*i/4;return <g key={i}><line x1={left} x2={width-right} y1={y(v)} y2={y(v)} className="chart-grid"/><text x={left-12} y={y(v)+4} textAnchor="end">{Math.round(v)}</text></g>;})}
      {ticks.map(i=><g key={i}><text x={x(i)} y={height-7} textAnchor={i===focus.start?'start':i===focus.end?'end':'middle'}>{<UiText text={label(i)}/>}</text></g>)}
      {(['intake','burn'] as const).map(key=><g key={key}>{energySegments(points,key).map(segment=><path key={segment.from} d={`M${x(segment.from)},${y(points[segment.from][key]!)} L${x(segment.to)},${y(points[segment.to][key]!)}`} className={`chart-line ${key==='intake'?'intake-line':'burn-line'} ${segment.gap?'gap-line':''}`}/>)}</g>)}
      {(['intake','burn'] as const).map(key=><g key={key}>{focus.measured.filter(i=>points[i][key]!==null).map(i=><g key={i}><circle cx={x(i)} cy={y(points[i][key]!)} r={i===active?5:3} className={key==='intake'?'intake-point':'burn-point'}/>{(focus.measured.length<=6||i===active)&&<text x={x(i)} y={key==='intake'?y(points[i][key]!)-12:Math.min(height-bottom-5,y(points[i][key]!)+22)} textAnchor={i===focus.start?'start':i===focus.end?'end':'middle'} className={`chart-value ${key}-value`}>{format(points[i][key])}</text>}</g>)}</g>)}
      {focus.measured.length>0&&<line x1={x(active)} x2={x(active)} y1={top} y2={height-bottom} className="chart-cursor"/>}
     </LocalizedControl>
    </LocalizedControl>
    <div className="chart-readout" aria-live="polite"><span>{<UiText text={period==='年'?`${Number(chosen.date.slice(5,7))}月 · 日均`:label(active)}/>}{currentDay&&<small><UiText text="今日累计"/></small>}</span><span><i className="intake-dot"/><UiText text="摄入"/><b>{format(chosen.intake)}</b><small>kcal</small></span><span><i className="burn-dot"/><UiText text="运动"/><b>{<UiText text={chosen.burn===null?'未记录':format(chosen.burn)}/>}</b>{chosen.burn!==null&&<small>kcal</small>}</span></div>
    <div className="trend-meta"><span>{<UiText text={focus.measured.length?`${label(focus.start)} — ${label(focus.end)} · ${focus.measured.length}${period==='年'?'个月':'天'}有记录`:'该周期暂无记录'}/>}</span><span>{<UiText text={currentDay?'今天尚未结束，数值为当前累计':'虚线跨未记录日期'}/>}</span></div>
   </div>:<TodayPreview status={status} today={today} loading={loading} onOpen={onOpen}><TrainingCalendar records={records} today={date}/></TodayPreview>}
  </MotionSurface>
 </LocalizedControl>;
}
function TodayPreview({status,today,loading,onOpen,children}:{status?:import('@/lib/meal-day').DayInfo;children?:React.ReactNode;today:ReturnType<typeof summarizeDay>;loading:boolean;onOpen:(id:string)=>void}) {
 const [all,setAll]=useState(false);
 return <div className="today-view">
  <LocalizedControl as="section" className="today-grid" aria-label="今日总结">
   <article className="board-panel today-card"><div className="today-card-heading"><span><Utensils size={17}/><UiText text="饮食摄入"/></span><LocalizedControl as="button" aria-label="查看饮食记录" onClick={()=>onOpen('meal')}><ArrowUpRight size={17}/></LocalizedControl></div><b className="today-number"><Count text={loading?'—':format(status?.mode==='fast'?0:today.intake)}/><small> kcal</small></b><p>{status?.unknown?<UiText text="自由饮食 · 已记部分"/>:status?.mode==='fast'?<UiText text="全天禁食"/>:<>{today.meals} <UiText text="餐已记录"/>{today.meals>today.analyzedMeals&&<> · {today.meals-today.analyzedMeals} <UiText text="餐未分析"/></>}</>}</p><div className="macro-row"><span><UiText text="蛋白质"/><b>{format(today.intake === null ? null : today.protein)}g</b></span><span><UiText text="碳水"/><b>{format(today.intake === null ? null : today.carbs)}g</b></span><span><UiText text="脂肪"/><b>{format(today.intake === null ? null : today.fat)}g</b></span></div></article>
   <article className="board-panel today-card"><div className="today-card-heading"><span><Flame size={17}/><UiText text="运动消耗"/></span><LocalizedControl as="button" aria-label="查看健身计划" onClick={()=>onOpen('fitness')}><ArrowUpRight size={17}/></LocalizedControl></div><b className="today-number"><Count text={loading?'—':format(today.burn)}/><small> kcal</small></b><p>{today.exercise} <UiText text="次已完成训练 ·"/>{today.exerciseMinutes} <UiText text="分钟"/></p>{today.exercise>today.measuredExercise&&<div className="today-note"><Activity size={15}/>{today.exercise-today.measuredExercise} <UiText text="次训练待补录消耗"/></div>}</article>
  </LocalizedControl>

  {today.pending.length>0&&<section className="board-panel today-plan"><div className="board-heading"><h2><UiText text="今日待办"/></h2><div className="today-plan-counts"><span>{today.pending.length} <UiText text="项"/></span><span className="today-completed"><Check size={14} aria-hidden="true"/>{today.completed} <UiText text="条已完成"/></span></div></div>{today.pending.slice(0,all?undefined:3).map(r=><button key={r.id} onClick={()=>onOpen(mediaKind(r.kind)?'library':r.kind)}><span><i/>{r.title}</span><small>{<UiText text={r.status}/>}<ArrowUpRight size={14}/></small></button>)}{today.pending.length>3&&<button className="quiet" aria-expanded={all} onClick={()=>setAll(!all)}>{all?<UiText text="收起"/>:<><UiText text="查看全部"/> {today.pending.length} <UiText text="项"/></>}</button>}</section>}
  {children}

 </div>;
}
