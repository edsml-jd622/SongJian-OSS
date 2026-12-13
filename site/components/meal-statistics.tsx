'use client';
import {useDays} from './meal-days';
import {deviceToday} from '@/lib/meal-diary';
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { UiText, LocalizedControl } from './language';
import NutritionCoach from './nutrition-coach';
import { Tabs } from './motion';
import { calendarPeriod, dailyTrend } from '@/lib/dashboard';
import type { LifeRecord } from '@/lib/record';
export default function MealStatistics({records,date,loading}:{records:LifeRecord[];date:string;loading:boolean}) {
 const [period,setPeriod]=useState<'周'|'月'>('周'),[offset,setOffset]=useState(0);
 const bounds=calendarPeriod(date,period,offset),days=Math.round((Date.parse(bounds.end)-Date.parse(bounds.start))/86400000)+1;
 const {days:states,error}=useDays(bounds.start,bounds.end,JSON.stringify(records.filter(r=>r.kind==='meal').map(r=>[r.id,r.date,r.status,r.detail])));
 const today=deviceToday(),elapsed=states.filter(d=>d.date<=today),free=elapsed.filter(d=>d.unknown).length;
 const rows=dailyTrend(records,bounds.end,days).map(row=>{
  const status=elapsed.find(d=>d.date===row.date);
  const total=status?.complete?status.total:null;
  return {...row,intake:total?.calories_kcal??null,protein:total?.protein_g??null,carbs:total?.carbs_g??null,fat:total?.fat_g??null}
 });
 const measured=rows.filter(row=>row.intake!==null),max=Math.max(1,...rows.map(row=>row.intake??0));
 const average=(key:'intake'|'protein'|'carbs'|'fat')=>loading||!measured.length?'—':Math.round(measured.reduce((sum,row)=>sum+(row[key]??0),0)/measured.length).toLocaleString('zh-CN');
 return <section className="meal-statistics" aria-busy={loading}><div className="meal-statistics-toolbar"><Tabs items={['周','月']} value={period} onChange={value=>{setPeriod(value as '周'|'月');setOffset(0);}}/><div className="period-navigation"><LocalizedControl as="button" aria-label="上一周期" onClick={()=>setOffset(v=>v-1)}><ChevronLeft size={19}/></LocalizedControl><span>{bounds.start} — {bounds.end}</span><LocalizedControl as="button" aria-label="下一周期" disabled={offset===0} onClick={()=>setOffset(v=>v+1)}><ChevronRight size={19}/></LocalizedControl></div></div><div className="meal-statistics-summary">{(['intake','protein','carbs','fat'] as const).map((key,index)=><article key={key}><small><UiText text={['日均摄入','蛋白质','碳水','脂肪'][index]}/></small><strong>{average(key)}<small>{index===0?' kcal':' g'}</small></strong></article>)}</div><NutritionCoach date={date} mode="trends" refreshKey={JSON.stringify(records.filter(r=>r.kind==='meal').map(r=>[r.id,r.date,r.status,r.detail]))}/><div className="board-panel"><h2><UiText text="摄入趋势"/></h2><p className="muted"><UiText text="日均只计算完整记录日，自由饮食和待补记录不计入。"/></p>{error?<p role="alert">{error}</p>:loading||!states.length?<p role="status"><UiText text="正在加载餐食…"/></p>:!measured.length?<p className="empty"><UiText text="该周期还没有完整记录日"/></p>:<div className="meal-statistics-bars">{rows.map((row,index)=><div key={row.date}><span title={row.date+' · '+(row.intake===null?states.find(d=>d.date===row.date)?.unknown?<UiText text="自由饮食"/>:<UiText text="未完整记录"/>:Math.round(row.intake)+' kcal')} style={{height:row.intake===null?'0':Math.max(2,row.intake/max*100)+'%'}}/><small>{period==='周'||index%5===0||index===rows.length-1?row.date.slice(8):''}</small></div>)}</div>}<p className="muted">{states.length>0&&<><UiText text="完整"/> {measured.length} <UiText text="天"/> · <UiText text="自由饮食"/> {free} <UiText text="天"/> · <UiText text="待补"/> {elapsed.length-free-measured.length} <UiText text="天"/></>}</p></div>{measured.length>0&&!loading&&<details className="board-panel"><summary><UiText text="每日明细"/></summary><div className="meal-statistics-table"><table><thead><tr>{['日期','热量 (kcal)','蛋白质 (g)','碳水 (g)','脂肪 (g)'].map(label=><th key={label}><UiText text={label}/></th>)}</tr></thead><tbody>{measured.map(row=><tr key={row.date}><td>{row.date}</td>{[row.intake,row.protein,row.carbs,row.fat].map((value,index)=><td key={index}>{Math.round(value??0)}</td>)}</tr>)}</tbody></table></div></details>}</section>;
}
