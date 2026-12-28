'use client';
import {personalResults} from '@/lib/personal-food-search';
import {LibraryExtras} from './library-extras';
import UndoDelete, { useUndoDelete } from './undo-delete';
import { LanguageSwitch, UiText, LocalizedControl } from '@/components/language';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChefHat, Plus as RecipePlus, Search, Pencil, Trash2 } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { MealPresetLibrary } from './meal-presets';
import { Tabs } from './motion';
import type { LibraryFood } from '@/lib/meal-composition';
import { FoodSheet, FoodCover, FoodBasis, foodApi } from './food-ui';
import PreparationSheet from './preparation-sheet';
import FoodEditor from './food-editor';
import SharedFoodLibrary from './shared-food-library';

export type FoodLibraryTab = '常吃食物' | '常吃套餐' | '共享';

export default function FoodLibrary({embedded=false,createRequest=0,activeTab,onTabChange}:{embedded?:boolean;createRequest?:number;activeTab?:FoodLibraryTab;onTabChange?:(tab:FoodLibraryTab)=>void}) {
 const [localTab,setLocalTab]=useState('常吃食物'),[createPreset,setCreatePreset]=useState(0);
 const tab=activeTab??localTab,seenCreate=useRef(createRequest);
 function changeTab(value:string){setLocalTab(value);onTabChange?.(value as FoodLibraryTab);setCreatePreset(0);}
 const [items, setItems] = useState<LibraryFood[]>([]), [query, setQuery] = useState(''), [actions,setActions]=useState<LibraryFood|null>(null), [editing, setEditing] = useState<LibraryFood | null | undefined>(), [error, setError] = useState(''), [loading, setLoading] = useState(true);
 const [cooking,setCooking]=useState<LibraryFood>();
 const deletions=useUndoDelete(setError);
 async function refresh(strict = false) { try { setItems(await foodApi<LibraryFood[]>('/api/foods?format=units&preparation=1')); setError(''); } catch (reason) { setError((reason as Error).message); if(strict)throw reason; } finally { setLoading(false); } }
 useEffect(() => {
  const update=()=>{void refresh();};
  update();window.addEventListener('songjian-foods-updated',update);
  return()=>window.removeEventListener('songjian-foods-updated',update);
 }, []);
 useEffect(()=>{if(seenCreate.current===createRequest)return;seenCreate.current=createRequest;if(tab==='常吃套餐')setCreatePreset(value=>value+1);else if(tab==='常吃食物')setEditing(null);},[createRequest,tab]);
 const visible = personalResults(items.filter(item=>!deletions.pending.some(p=>p.id===item.id)),query);
 return <div className={embedded?"food-library-page food-library-embedded":"food-library-page"}>{!embedded&&<><div className="standalone-language"><LanguageSwitch/></div><a className="text-link" href="/space?section=meal"><ArrowLeft size={16} /> <UiText text="返回饮食记录"/></a></>}{!embedded&&<header className="food-library-heading"><div><h1><UiText text="食物库"/></h1></div>{tab==='共享'?null:tab==='常吃食物'?<button className="primary" onClick={() => setEditing(null)}><Plus size={17} /> <UiText text="新建食物"/></button>:<button className="primary" onClick={()=>setCreatePreset(value=>value+1)}><Plus size={17}/> <UiText text="新建套餐"/></button>}</header>}<Tabs items={['常吃食物','常吃套餐','共享']} value={tab} onChange={changeTab}/>{tab==='共享'?<SharedFoodLibrary createRequest={createRequest} hasAddNavigation={embedded}/>:tab==='常吃套餐'?<MealPresetLibrary createRequest={createPreset}/>:<><label className="record-search"><Search size={18} /><LocalizedControl as="input" type="search" aria-label="搜索食物库" placeholder="搜索食物" value={query} onChange={e => setQuery(e.target.value)} /></label>{error && <p role="alert" className="alert">{<UiText text={error}/>}<button onClick={() => void refresh()}><UiText text="重试"/></button></p>}<div className="food-library-grid">{visible.map(item => <article key={item.id} className="food-library-card"><FoodCover food={item.food} /><div className="food-card-copy"><h2>{item.food.name}</h2><FoodBasis food={item.food} />{item.food.nutrition && <small><UiText text="蛋白质"/>{item.food.nutrition.protein_g}<UiText text="g · 碳水"/>{item.food.nutrition.carbs_g}<UiText text="g · 脂肪"/>{item.food.nutrition.fat_g}g</small>}<button className="prep-link" data-ready={!!item.food.preparations?.length} type="button" onClick={()=>setCooking(item)}><span>{item.food.preparations?.length?<><ChefHat size={17} aria-hidden="true"/><UiText text="按配方制作"/></>:<><RecipePlus size={16} aria-hidden="true"/><UiText text="添加配方"/></>}</span></button></div><div className="food-library-actions"><button type="button" className="icon-button" aria-label={item.food.name+"更多操作"} onClick={()=>setActions(item)}>•••</button></div>{actions?.id===item.id&&<FoodSheet title={item.food.name} onClose={()=>setActions(null)}><div className="form-content compact-actions"><LocalizedControl as="button" className="secondary" aria-label={'编辑' + item.food.name} onClick={() => {setActions(null);setEditing(item)}}><Pencil size={17} /> <UiText text="编辑食物"/></LocalizedControl><LocalizedControl as="button" className="quiet danger"  aria-label={'移出食物库：' + item.food.name} onClick={()=>{setActions(null);deletions.schedule(item.id,item.food.name,async()=>{await foodApi('/api/foods',{id:item.id},'DELETE');setItems(values=>values.filter(value=>value.id!==item.id));});}}><Trash2 size={16} /> <UiText text="移出食物库"/></LocalizedControl></div></FoodSheet>}</article>)}</div><LibraryExtras query={query} items={items} reload={()=>refresh(true)}/>{!query&&!visible.length && <div className="empty">{<UiText text={loading ? '正在加载食物…' : query ? '没有找到这个食物' : '把常吃的食物收在这里，下次只需调整数量。'}/>}</div>}</>}{editing !== undefined && <FoodEditor key={editing?.id ?? 'new'} item={editing} onClose={() => setEditing(undefined)} onSaved={()=>refresh(true)} />}{cooking&&<PreparationSheet item={cooking} close={()=>setCooking(undefined)} saved={updated=>{setItems(list=>list.map(i=>i.id===updated.id?updated:i));setCooking(updated)}}/>}<UndoDelete pending={deletions.pending} undo={deletions.undo}/></div>;
}
