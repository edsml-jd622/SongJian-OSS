'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {useState} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {ChoiceRow,Facts,Scanner,useChoices} from './catalog-choices';
import {FoodSheet,foodApi,foodFormat,FoodBasis} from './food-ui';
import type {Choice} from '@/lib/basic-food';
import {makeRecipe} from '@/lib/food-recipe';
import {entryNutrition,type LibraryFood,type MealEntry} from '@/lib/meal-composition';

export function LibraryExtras({query,items,reload}:{query:string;items:LibraryFood[];reload:()=>Promise<void>}){
 const [picked,pick]=useState<Choice|null>(null),[recipe,start]=useState(false);
 const [name,setName]=useState(''),[search,setSearch]=useState(''),[count,setCount]=useState('1');
 const [entries,setEntries]=useState<MealEntry[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const {choices,ready,error:failed}=useChoices(items,recipe?search:query,!!(recipe||query.trim()));
 const result=makeRecipe(name.trim()||'菜谱',entries,Number(count));
 const visible=choices.filter(i=>i.origin);
 function close(){pick(null);start(false);setName('');setSearch('');setEntries([]);setCount('1');setError('')}
 async function save(){
  const food=picked?.food??result;
  if(!food||busy)return;
  setBusy(true);setError('');
  try{await foodApi('/api/foods',food);await reload();window.dispatchEvent(new Event('songjian-foods-updated'));close()}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 function add(item:Choice){
  setEntries(list=>[...list,{id:crypto.randomUUID(),foodId:null,food:item.food,quantity:item.food.facts?.source==='recipe'?1:item.food.basis.amount}]);setSearch('');
 }
 return <><div className="catalog-links"><button type="button" className="text-link" onClick={()=>start(true)}><LabelI18n text={"自制菜谱"}/></button><Scanner choose={pick}/></div>
 {!!query.trim()&&!recipe&&<div className="catalog-results">{visible.map(i=><ChoiceRow key={i.id} item={i} choose={pick}/>)}{failed?<small><LabelI18n text="基础食物库加载失败"/></small>:ready&&!choices.length?<p><LabelI18n text="未找到食物，可手动添加。"/></p>:null}</div>}
 {(picked||recipe)&&createPortal(<FoodSheet title={picked?.food.name??'自制菜谱'} onClose={close} busy={busy} dirty={!!entries.length||!!name}><div className="form-content catalog-tools">
 {picked?<><FoodBasis food={picked.food} showMacros/><Facts food={picked.food} amount={picked.food.basis.amount}/></>:<>
 <ControlI18n as="input" aria-label="菜谱名" placeholder="菜谱名，如番茄炒蛋" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/>
 {entries.map((entry,j)=><div className="catalog-line" key={entry.id}><span>{entry.food.name}</span><input aria-label={entry.food.name+'用量'} type="number" inputMode="decimal" min="0.01" step="any" value={entry.quantity||''} onChange={e=>setEntries(entries.map((x,i)=>i===j?{...x,quantity:Number(e.target.value)}:x))}/><span>{entry.food.basis.unit}</span><button className="icon-button" type="button" aria-label={'移除'+entry.food.name} onClick={()=>setEntries(entries.filter(x=>x!==entry))}><X size={16}/></button></div>)}
 {entries.length<30&&<><ControlI18n as="input" type="search" aria-label="搜索食材" placeholder="搜索食材" value={search} onChange={e=>setSearch(e.target.value)}/>
 {(search||!entries.length)&&choices.filter(x=>x.food.nutrition).slice(0,search?8:3).map(i=><ChoiceRow key={i.id} item={i} choose={add}/>)}</>}
 <label><LabelI18n text={"分成几份"}/><input type="number" inputMode="numeric" value={count} min={1} max={100} onChange={e=>setCount(e.target.value)}/></label>
 {result&&<><b><LabelI18n text={"整道菜"}/> {foodFormat(result.nutrition!.calories_kcal)} <LabelI18n text="kcal · 每份"/> {foodFormat(entryNutrition({id:'preview',foodId:null,quantity:1,food:result})!.calories_kcal)} kcal</b><FoodBasis food={result} showMacros/></>}
 </>}
 {error&&<p role="alert">{error}</p>}<button type="button" className="primary" disabled={busy||(!picked&&(!name.trim()||!result))} onClick={()=>void save()}>{picked?<LabelI18n text={"加入常吃食物"}/>:<LabelI18n text={"保存菜谱"}/>}</button>
 </div></FoodSheet>,document.body)}
 </>
}
