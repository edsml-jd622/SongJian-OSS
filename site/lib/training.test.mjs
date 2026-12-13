import test from 'node:test';
import assert from 'node:assert/strict';
import { availableTrainingActions, builtInTrainingActions, initialTrainingDocs, planForDate, instantiateTemplate, newExercise, newSet, growthSuggestion, actionSchema, sessionSchema, volume } from './training.ts';
const initial=initialTrainingDocs('2026-10-25');
const action=initial.find(d=>d.kind==='action').value;
test('new seated dip is available to existing libraries without resetting or overriding saved actions',()=>{
 const old=initial.filter(d=>d.id!=='builtin-seated-dip'),before=structuredClone(old);
 const available=availableTrainingActions(old);
 assert.equal(available.filter(a=>a.id==='builtin-seated-dip').length,1);
 assert.deepEqual(old,before,'catalog upgrade does not write training history or templates');
 const saved={id:'builtin-seated-dip',kind:'action',revision:2,mutation:'saved',value:{...builtInTrainingActions[0].action,name:'我自己的臂屈伸',rest:120}};
 assert.equal(availableTrainingActions([...old,saved]).find(a=>a.id===saved.id).action.rest,120);
 assert.equal(availableTrainingActions([...old,{...saved,id:'custom-dip'}]).filter(a=>a.action.illustration==='model-seated-dip').length,1);
 assert.equal(initial.find(d=>d.id==='starter-cardio').value.exercises[0].action.type,'stairs');
 assert.equal(initial.find(d=>d.id==='starter-cardio').value.exercises[0].sets[0].seconds,1800);
});
function fixture(assisted=false){const e=newExercise('test',{...action,measure:assisted?'assisted':'weight'});e.sets=Array.from({length:3},()=>({...newSet(),weight:20,reps:8}));e.growth={enabled:true,min:8,max:12,increment:2.5,confirmations:2};return e;}
function session(t,reps,date='2026-10-25',history=[]){const exercises=instantiateTemplate(t,history);exercises[0].sets.forEach((s,i)=>{s.done=true;s.reps=reps[i];});return{name:'合成训练',date,timezone:'Europe/London',startedAt:date+'T10:00:00Z',endedAt:date+'T11:00:00Z',state:'completed',templateId:'test',exercises,notes:'',restUntil:null};}
test('weekly schedule applies from its effective date and snapshots templates',()=>{
 assert.equal(planForDate(initial,'2026-10-24'),null);assert.equal(planForDate(initial,'2026-10-25').template.name,'下半身');assert.equal(planForDate(initial,'2026-10-26').template.name,'上半身');assert.equal(planForDate(initial,'2026-10-27').template.name,'爬楼 30 分钟');assert.equal(planForDate(initial,'2026-10-31'),null);
 const cloned=structuredClone(initial);cloned.find(d=>d.id==='starter-upper').value.name='更改后的模板';assert.equal(planForDate(cloned,'2026-10-26').template.name,'上半身');
});
test('two consecutive all-formal-set successes trigger weight progression and maintain new baseline',()=>{
 const e=fixture(),t={name:'测试',exercises:[e]},a=session(t,[12,12,12],'2026-10-20'),b=session(t,[12,12,12],'2026-10-22');
 assert.equal(growthSuggestion(e,[a]).progress,false);assert.equal(growthSuggestion(e,[a,b]).weight,22.5);
 const c=session(t,[8,8,8],'2026-10-24',[a,b]);assert.equal(c.exercises[0].sets[0].weight,22.5);assert.equal(growthSuggestion(e,[a,b,c]).weight,22.5);assert.equal(growthSuggestion(e,[a,b,c]).progress,false);
 const d=session(t,[12,12,12],'2026-10-26',[a,b,c]),f=session(t,[12,12,12],'2026-10-28',[a,b,c,d]);assert.equal(growthSuggestion(e,[a,b,c,d,f]).weight,25);
 assert.equal(e.sets[0].weight,20,'template never mutated');
});
test('missed groups, excluded groups, set-count changes and different templates cannot trigger growth',()=>{
 const e=fixture(),t={name:'测试',exercises:[e]},a=session(t,[12,12,12],'2026-10-20'),b=session(t,[12,12,10],'2026-10-22'),c=session(t,[12,12,12],'2026-10-24');assert.equal(growthSuggestion(e,[a,b,c]).streak,1);
 b.exercises[0].sets[2].reps=12;b.exercises[0].sets[2].excludeGrowth=true;assert.equal(growthSuggestion(e,[a,b]).progress,false);
 const other=fixture();assert.equal(growthSuggestion(other,[a,c]).progress,false);
 const changed=structuredClone(e);changed.growth.increment=5;assert.equal(growthSuggestion(changed,[a,c]).progress,false);
});
test('warmup ignored and assistance decreases; zero never becomes missing',()=>{
 const e=fixture(true);e.sets.unshift({...newSet(),warmup:true,weight:30,reps:3});const t={name:'测试',exercises:[e]},a=session(t,[0,12,12,12],'2026-10-20'),b=session(t,[0,12,12,12],'2026-10-22');assert.equal(growthSuggestion(e,[a,b]).weight,17.5);assert.equal(volume(a),0);
 const strength=fixture();strength.sets[0].weight=0;assert.equal(actionSchema.safeParse(action).success,true);
 assert.equal(sessionSchema.safeParse({...a,endedAt:null}).success,false);assert.equal(sessionSchema.safeParse({...a,date:'2026-02-30'}).success,false);
});
