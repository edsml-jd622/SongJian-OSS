import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeDay, dailyTrend, calendarPeriod, periodTrend, energySegments, trendFocus, nearestMeasured } from './dashboard.ts';
const record=(kind,detail={},status='已完成',date='2026-10-13')=>({id:crypto.randomUUID(),kind,title:'记录',date,status,detail:JSON.stringify(detail),imageId:null,published:0,createdAt:''});
const analysis={calories_kcal:600,protein_g:30,carbs_g:65,fat_g:18};
test('only completed, analyzed meals and measured workouts enter energy totals',()=>{
 const items=[record('meal',{analysis}),record('meal',{analysis},'计划中'),record('meal',{}),record('fitness',{minutes:45,energyKcal:280}),record('fitness',{minutes:15}),record('fitness',{minutes:30,energyKcal:150},'计划中'),record('study',{minutes:20}),record('study',{minutes:50},'进行中')];
 const day=summarizeDay(items,'2026-10-13');
 assert.equal(day.intake,600);assert.equal(day.burn,280);assert.equal(day.meals,2);assert.equal(day.analyzedMeals,1);assert.equal(day.exerciseMinutes,60);assert.equal(day.measuredExercise,1);assert.equal(day.studyMinutes,20);assert.equal(day.pending.length,3);
});
test('missing values stay missing while an explicitly recorded zero is valid',()=>{
 assert.equal(summarizeDay([],'2026-10-13').intake,null);assert.equal(summarizeDay([record('fitness',{minutes:45})],'2026-10-13').burn,null);
 assert.equal(summarizeDay([record('fitness',{energyKcal:0})],'2026-10-13').burn,0);
});
test('trends include every calendar day and cross year boundaries without shifting dates',()=>{
 const points=dailyTrend([record('meal',{analysis},'已完成','2025-12-31')],'2026-01-02',4);
 assert.deepEqual(points.map(p=>p.date),['2025-12-30','2025-12-31','2026-01-01','2026-01-02']);assert.equal(points[1].intake,600);assert.equal(points[0].intake,null);assert.equal(points[2].intake,null);
});
test('calendar views handle Monday weeks, leap months and quarter/year navigation',()=>{
 assert.deepEqual(calendarPeriod('2026-01-01','周',0),{start:'2025-12-29',end:'2026-01-04'});
 assert.deepEqual(calendarPeriod('2024-03-14','月',-1),{start:'2024-02-01',end:'2024-02-29'});
 assert.deepEqual(calendarPeriod('2026-01-14','季',-1),{start:'2025-10-01',end:'2025-12-31'});
 assert.deepEqual(calendarPeriod('2026-10-14','年',-1),{start:'2025-01-01',end:'2025-12-31'});
});
test('year view averages recorded days per month and keeps its overall mean weighted by days',()=>{
 const items=[record('meal',{analysis:{...analysis,calories_kcal:100}},'已完成','2026-01-01'),record('meal',{analysis:{...analysis,calories_kcal:300}},'已完成','2026-01-03'),record('meal',{analysis:{...analysis,calories_kcal:500}},'已完成','2026-02-02')];
 const trend=periodTrend(items,'2026-10-14','年',0);
 assert.equal(trend.points.length,12);assert.equal(trend.points[0].intake,200);assert.equal(trend.points[1].intake,500);assert.equal(trend.points[2].intake,null);assert.equal(trend.averages.intake,300);
});
test('line segments connect measured values and distinguish missing-date gaps without fabricating zeros',()=>{
 assert.deepEqual(energySegments([{intake:0,burn:null},{intake:100,burn:null},{intake:null,burn:null},{intake:300,burn:50}],'intake'),[{from:0,to:1,gap:false},{from:1,to:3,gap:true}]);
});
test('sparse data uses its actual date range and selection snaps to recorded dates',()=>{
 const points=Array.from({length:31},(_,i)=>({intake:[7,9,12,13].includes(i)?600:null,burn:null}));
 assert.deepEqual(trendFocus(points),{start:7,end:13,measured:[7,9,12,13]});assert.equal(nearestMeasured([7,9,12,13],2),7);assert.equal(nearestMeasured([7,9,12,13],11.8),12);
 const single=points.map((p,i)=>({...p,intake:i===0?600:null}));assert.deepEqual(trendFocus(single),{start:0,end:1,measured:[0]});
 assert.deepEqual(trendFocus([{intake:null,burn:null},{intake:null,burn:null}]),{start:0,end:1,measured:[]});
});
