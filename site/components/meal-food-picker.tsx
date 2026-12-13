'use client';
import PortionSlider from './portion-slider';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {OriginTag,ChoiceRow,Facts,Scanner,useChoices} from './catalog-choices';
import {savedAmounts,quickAmounts,smallDefaults} from '@/lib/portion-suggestions';
import type {Choice} from '@/lib/basic-food';
import { ChevronUp, Search } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { canonicalFoodUnit, convertFoodQuantity } from '@/lib/food-units';
import { compositionSchema, type LibraryFood, type MealEntry } from '@/lib/meal-composition';
import { appendPreset, type FoodPortionPreference, type MealPreset } from '@/lib/food-editing';
import { Tabs } from './motion';
import { FoodBasis, FoodCover, FoodPortion, FoodSheet, foodApi, foodFormat } from './food-ui';
import SharedMealPicker, { type ReceiveMealEntries } from './shared-meal-picker';

export default function MealFoodPicker({ entries, onEntries, onManual, onBusy, onCollapse, active = true }: { entries: MealEntry[]; onEntries: ReceiveMealEntries; onManual: () => void; onBusy: (busy: boolean) => void; onCollapse?: () => void; active?: boolean }) {
 const resultsList=useRef<HTMLDivElement>(null);

 const portionPreview = useRef<HTMLDivElement>(null);
 const [foods, setFoods] = useState<LibraryFood[]>([]), [portions, setPortions] = useState<FoodPortionPreference[]>([]), [presets, setPresets] = useState<MealPreset[]>([]);
 const [tab, setTab] = useState('食物'), [query, setQuery] = useState(''), [selected, setSelected] = useState<Choice | null>(null), [quantity, setQuantity] = useState(''), [unit,setUnit]=useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [loading, setLoading] = useState(true), [notice, setNotice] = useState('');
 useEffect(()=>{if(resultsList.current)resultsList.current.scrollTop=0},[query,tab]);
 async function refresh() { setSelected(null); setLoading(true); setError(''); try { const [f, p, s] = await Promise.all([foodApi<LibraryFood[]>('/api/foods?format=units'), foodApi<FoodPortionPreference[]>('/api/food-portions'), foodApi<MealPreset[]>('/api/meal-presets')]); setFoods(f); setPortions(p); setPresets(s); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }
 useEffect(() => { void refresh(); }, []);
 useEffect(() => { if (!active) setSelected(null); }, [active]);
 const {choices,history,error:catalogError,ready,catalogs,pending,missing,retryShared}=useChoices(foods,query,active,true);
 const [previous,setPrevious]=useState<number>();
 function choose(item:Choice){
  const portion=item.food.conversions?.[0];
  const last=item.last??portions.find(p=>p.foodId===item.id&&p.unit===item.food.basis.unit)?.quantity;
  setPrevious(last);
  const usual=history.find(h=>h.id===(item.sharedId?'shared:'+item.sharedId:item.id)&&h.unit===canonicalFoodUnit(item.food.basis.unit))?.quantity??last;
  const byUnit=portion&&item.food.facts&&(!usual||Number.isInteger(usual*2/portion.basisQuantity));
  const value=byUnit?(usual?usual/portion.basisQuantity:1):(usual??(item.food.facts?.source==='recipe'?1:smallDefaults(item.food,item.food.basis.unit)?.[1]??item.food.basis.amount));
  setSelected(item);setUnit(byUnit?portion.unit:item.food.basis.unit);setQuantity(String(usual??(byUnit?value*portion.basisQuantity:value)));
  setError('');setNotice('');
 }
 const match = (text: string) => text.normalize('NFKC').toLowerCase().includes(query.trim().normalize('NFKC').toLowerCase());
 const canonicalQuantity = Number(quantity);
 const options=selected?quickAmounts(selected.food,unit,savedAmounts(selected,history),previous):[];
 const preview: MealEntry | null = selected ? { id: selected.id, foodId: selected.origin?null:selected.id, food: selected.food, quantity: canonicalQuantity } : null;
 return <div className="food-picker-inner"><div className="food-picker-toolbar"><Tabs items={['食物','套餐']} value={tab} onChange={value => { setTab(value); setSelected(null); setError(''); setNotice(''); }} />{<label className="record-search food-picker-search"><Search size={16} /><LocalizedControl as="input" aria-label="搜索食物或套餐" type="search" placeholder={tab==='食物'?'搜食物、拼音':'搜套餐或食材'} value={query} onChange={e => {setQuery(e.target.value);setNotice('')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();if(tab==='食物'&&choices.length===1)choose(choices[0])}}} /></label>}{onCollapse&&<LocalizedControl as="button" type="button" className="icon-button food-picker-collapse" aria-label="收起食物选择" disabled={busy} onClick={onCollapse}><ChevronUp size={18}/></LocalizedControl>}</div><div className="food-picker-stage"><><div className="food-picker-list" ref={resultsList}>{tab === '食物' ? choices.map(item=>item.origin?<ChoiceRow key={item.id} item={item} choose={choose}/>:<button className="food-picker-row" type="button" key={item.id} onClick={()=>choose(item)}><FoodCover food={item.food}/><span className="food-card-copy"><b>{item.food.name}</b><FoodBasis food={item.food}/></span><OriginTag kind="personal"/><Plus size={16}/></button>) : presets.filter(item => match(item.name) || item.entries.some(entry => match(entry.food.name))).map(item => <button type="button" className="food-picker-row" key={item.id} onClick={event => { try { onEntries(appendPreset(entries, item), event.currentTarget.getBoundingClientRect()); setError(''); setNotice('已加入“' + item.name + '” · ' + item.entries.length + ' 项食物'); } catch { setError('加入后超过一餐 30 项或营养上限，请先调整本餐。'); } }}><span className="food-card-copy"><b>{<UiText text={item.name}/>}</b><small>{item.entries.length} <UiText text="项 ·"/>{item.entries.map(entry => entry.food.name).join('、')}</small></span><OriginTag kind="personal"/><Plus size={16} /></button>)}
 {active&&tab==='套餐'&&<SharedMealPicker catalogs={catalogs} entries={entries} query={query} onEntries={onEntries} added={name=>{setNotice('已添加 '+name);setQuery('')}}/>}
 </div>{missing&&<button type="button" className="text-link" onClick={retryShared}><UiText text="部分共享内容加载失败，重试"/></button>}{catalogError&&<small><UiText text="基础库加载失败，仍可使用个人库。"/></small>}{(loading||(!ready&&!catalogError&&tab==="食物")) && <p className="muted"><UiText text="正在加载…"/></p>}{!loading && !pending && !(tab==='套餐'&&catalogs.some(c=>c.presets.some(p=>match(p.name)||p.entries.some(e=>match(e.food.name))))) && (ready||catalogError||tab!=="食物") && !error && !(tab === '食物' ? choices : presets.filter(item => match(item.name) || item.entries.some(entry => match(entry.food.name)))).length && <p className="muted">{<UiText text={tab === '食物' ? '没有找到食物，可以手动添加。' : '还没有套餐。在已保存餐食中点击“收藏套餐”。'}/>}</p>}</><div className="food-picker-actions">{tab==="食物"&&<Scanner choose={choose}/>}<button type="button" className="text-link" onClick={onManual}><Plus size={15} /> <UiText text="手动添加食物"/></button><a className="text-link" href="/space/foods" target="_blank" rel="noreferrer"><UiText text="管理食物库"/></a></div></div>{notice && <p className="picker-notice" role="status">{notice}</p>}{!selected && error && <p className="form-error" role="alert">{<UiText text={error}/>}<button type="button" className="quiet" onClick={() => void refresh()}><UiText text="重新加载"/></button></p>}{selected && preview && createPortal(<FoodSheet title={selected.food.name} className="food-portion-modal" busy={busy} onClose={()=>{setSelected(null);setError('');}}><section className="form-content food-portion-picker"><fieldset disabled={busy}><FoodBasis food={selected.food} /><PortionSlider key={selected.id+unit} unit={unit} onUnit={setUnit} label="添加食物的数量" value={canonicalQuantity} food={selected.food} onChange={n=>setQuantity(String(n))}/><div className="portion-quick-options">{options.map(n=><button className="secondary" type="button" key={n} aria-pressed={canonicalQuantity===convertFoodQuantity(selected.food,n,unit,selected.food.basis.unit)} onClick={()=>setQuantity(String(convertFoodQuantity(selected.food,n,unit,selected.food.basis.unit)))}>{n} {unit}</button>)}</div><div className="portion-preview" ref={portionPreview}>{unit!==selected.food.basis.unit&&<small>≈ {foodFormat(canonicalQuantity)} {selected.food.basis.unit}</small>}<FoodPortion entry={preview} /></div><Facts food={selected.food} amount={canonicalQuantity}/><button className="primary" type="button" disabled={busy || !Number.isFinite(canonicalQuantity) || canonicalQuantity <= 0 || canonicalQuantity > 100000} onClick={async () => {
  const next = { ...preview, id: crypto.randomUUID(), food: structuredClone(selected.food) };
  const checked = compositionSchema.safeParse({ version: 1, analysisImageIds: [], entries: [...entries, next] });
  if (!checked.success) { setError('一餐最多 30 项食物，请检查数量与本餐营养上限。'); return; }
  setBusy(true); onBusy(true); setError(''); try { if(!selected.origin){const preference = await foodApi<FoodPortionPreference>('/api/food-portions', { foodId: selected.id, quantity: canonicalQuantity, unit: selected.food.basis.unit }); setPortions(values => [...values.filter(v => v.foodId !== selected.id), preference]);} onEntries(checked.data.entries, portionPreview.current?.getBoundingClientRect(),selected.sharedId?{[next.id]:selected.sharedId}:undefined); setNotice('已添加 ' + selected.food.name); setSelected(null);setQuery(''); } catch (e) { setError((e as Error).message); } finally { setBusy(false); onBusy(false); }
 }}>{<UiText text={busy ? '正在添加…' : '添加到这一餐'}/>}</button>{error && <p className="form-error" role="alert"><UiText text={error}/></p>}</fieldset></section></FoodSheet>,document.body)}</div>;
}
