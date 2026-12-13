'use client';
import UndoDelete, { useUndoDelete } from './undo-delete';
import { refreshAfterSave } from '@/lib/save-feedback';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useMemo, useRef, useState } from 'react';
import { presetPhotoCells } from '@/lib/preset-photo-layout';
import { Pencil, Search, Trash2 } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { recordRevision, type LifeRecord } from '@/lib/record';
import { compositionTotals, type MealEntry, type LibraryFood } from '@/lib/meal-composition';
import { diaryComposition, mealName } from '@/lib/meal-diary';
import { mealPresetSchema, type MealPreset } from '@/lib/food-editing';
import { FoodSheet, FoodPortion, FoodCover, FoodBasis, Quantity, foodApi } from './food-ui';
import { Nutrition } from './meal-analysis';
import { SubmitButton } from './motion';
import SaveBar from './save-bar';
import SharedCoverPicker from './shared-food-cover';

function PresetBackdrop({ entries }: { entries: MealEntry[] }) {
 const [failed, setFailed] = useState<Set<string>>(() => new Set());
 const photos = [...new Set(entries.map(entry => entry.food.coverImageId).filter((id): id is string => !!id && !failed.has(id)))];
 const cells = useMemo(() => presetPhotoCells(photos.length), [photos.length]);
 if (!photos.length) return null;
 return <div className="preset-card-backdrop" aria-hidden="true">{[false, true].map(blurred => <div key={String(blurred)} className={'preset-card-mosaic' + (blurred ? ' is-blurred' : '')}>{photos.map((id, index) => <div className="preset-card-photo" key={id} style={cells[index]}><img src={'/api/images/' + id} alt="" loading="lazy" decoding="async" onError={() => setFailed(current => current.has(id) ? current : new Set([...current, id]))} /></div>)}</div>)}</div>;
}

function PresetNutrition({ meal }: { meal: NonNullable<ReturnType<typeof compositionTotals>> }) {
 const rows = [['protein_g', '蛋白质'], ['carbs_g', '碳水'], ['fat_g', '脂肪']] as const;
 return <dl className="preset-nutrition"><div className="preset-energy"><dt><UiText text="热量" /></dt><dd>{meal.calories_kcal}<small>kcal</small></dd></div>{rows.map(([key, label]) => <div className="preset-macro" key={key}><dt><UiText text={label} /></dt><dd>{meal[key]}<small>g</small></dd></div>)}</dl>;
}

export function SaveMealPreset({ record, onClose }: { record: LifeRecord; onClose: () => void }) {
 const [name, setName] = useState(mealName(record.title) + '套餐'), [state, setState] = useState('idle'), [error, setError] = useState('');
 const id = useRef(crypto.randomUUID()), composition = diaryComposition(record);
 return <LocalizedControl as={FoodSheet} title="收藏常吃套餐" onClose={onClose} busy={state === 'loading'}><form onSubmit={async event => { event.preventDefault(); if (state === 'loading') return; setState('loading'); setError(''); try { await foodApi('/api/meal-presets', { id: id.current, recordId: record.id, expected:await recordRevision(record), name }); setState('success'); onClose(); } catch (e) { setState('error'); setError((e as Error).message); } }}><div className="form-content"><label><UiText text="套餐名称"/><LocalizedControl as="input" required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="例如：工作日早餐" /></label><div className="preset-foods">{composition.entries.map(entry => <div key={entry.id}><b>{entry.food.name}</b><small>{entry.quantity} {entry.food.basis.unit}</small><FoodPortion entry={entry} /></div>)}</div><p className="muted"><UiText text="保存这餐的食物与份量，下次可整套加入，再单独调整。"/></p>{error && <p role="alert" className="form-error">{<UiText text={error}/>}</p>}</div><div className="meal-composer-footer"><button type="button" className="secondary" disabled={state === 'loading'} onClick={onClose}><UiText text="取消"/></button><LocalizedControl as={SubmitButton} state={state} label="收藏套餐" /></div></form></LocalizedControl>;
}
export function PresetEditor({ item, onClose, onSaved, sharedSource }: {
 item: MealPreset | null; onClose: () => void; onSaved: () => Promise<void>;
 sharedSource?: { foods: LibraryFood[]; coverUrl?: (id: string) => string | undefined; initialCover?: string; save: (id: string, preset: Pick<MealPreset, 'name' | 'entries'>, cover: string | null | undefined) => Promise<unknown> };
}) {
 const [name,setName]=useState(item?.name??''),[entries,setEntries]=useState<MealEntry[]>(()=>structuredClone(item?.entries??[]));
 const [foods,setFoods]=useState<LibraryFood[]>([]),[query,setQuery]=useState(''),[loading,setLoading]=useState(!sharedSource),[loadError,setLoadError]=useState('');
 const [state,setState]=useState('idle'),[error,setError]=useState('');
 const [cover,setCover]=useState<string|null>(sharedSource?.initialCover??null),[coverBusy,setCoverBusy]=useState(false);
 const id=useRef(item?.id??crypto.randomUUID()),baseline=useRef(JSON.stringify({name,entries})),busy=state==='loading'||state==='success'||coverBusy,dirty=cover!==(sharedSource?.initialCover??null)||baseline.current!==JSON.stringify({name,entries});
 async function load(){setLoading(true);setLoadError('');try{setFoods(await foodApi<LibraryFood[]>('/api/foods?format=units'));}catch(e){setLoadError((e as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{if(!sharedSource)void load();},[]);
 const visible=(sharedSource?.foods??foods).filter(food=>food.food.name.normalize('NFKC').toLowerCase().includes(query.normalize('NFKC').toLowerCase())),total=compositionTotals(entries);
 async function save(event:React.FormEvent){event.preventDefault();if(busy)return;const parsed=mealPresetSchema.safeParse({name,entries});if(!parsed.success){setError('请填写名称并保留 1–30 项食物，检查数量和营养上限。');return;}setState('loading');setError('');try{if(sharedSource)await sharedSource.save(id.current,parsed.data,cover===(sharedSource.initialCover??null)?undefined:cover);else await foodApi('/api/meal-presets',{id:id.current,...parsed.data,...(item?{expected:item.revision}:{})},item?'PATCH':'POST');setState('success');if(!await refreshAfterSave(onSaved,setError))return;onClose();}catch(e){setState('error');setError((e as Error).message);}}
 return <LocalizedControl as={FoodSheet} title={sharedSource?(item?'编辑共享套餐':'新建共享套餐'):item?'编辑常吃套餐':'新建常吃套餐'} onClose={onClose} busy={state==='loading'||coverBusy} dirty={state!=='success'&&dirty}><form onSubmit={save}><div className="form-content">{sharedSource&&<SharedCoverPicker value={cover} onChange={setCover} onBusy={setCoverBusy} disabled={busy}/>}<fieldset disabled={busy}>
 <label><UiText text="套餐名称"/><LocalizedControl as="input" required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="例如：工作日早餐"/></label>
 <div className="preset-editor-heading"><h3><UiText text="食物清单"/><small>{entries.length}/30</small></h3></div>
 <div className="preset-editor-entries">{entries.map(entry=><article key={entry.id} className="preset-editor-entry"><FoodCover food={entry.food} src={entry.foodId ? sharedSource?.coverUrl?.(entry.foodId) : undefined}/><div className="preset-entry-copy"><b>{entry.food.name}</b><FoodPortion entry={entry}/><Quantity entry={entry} onChange={quantity=>setEntries(current=>current.map(row=>row.id===entry.id?{...row,quantity}:row))}/></div><LocalizedControl as="button" type="button" className="icon-button" aria-label={'移除'+entry.food.name} onClick={()=>setEntries(current=>current.filter(row=>row.id!==entry.id))}><Trash2 size={16}/></LocalizedControl></article>)}</div>
 <LocalizedControl as="section" className="preset-food-picker" aria-label="从食物库添加"><label className="record-search"><Search size={17}/><LocalizedControl as="input" type="search" aria-label="搜索套餐食物" placeholder="搜索食物库" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="preset-food-options">{visible.map(food=><button type="button" key={food.id} disabled={entries.length>=30} onClick={()=>setEntries(current=>current.length>=30?current:[...current,{id:crypto.randomUUID(),foodId:food.id,food:structuredClone(food.food),quantity:food.food.basis.amount}])}><FoodCover food={food.food} src={sharedSource?.coverUrl?.(food.id)}/><span><b>{food.food.name}</b><FoodBasis food={food.food}/></span><Plus size={18}/></button>)}</div>{loadError?<p role="alert" className="form-error">{loadError}<button type="button" className="quiet" onClick={()=>void load()}><UiText text="重试"/></button></p>:!visible.length&&<p className="muted">{<UiText text={loading?'正在加载食物…':query?'没有找到食物':'食物库还没有条目，请先新建食物。'}/>}</p>}</LocalizedControl>
 {entries.length>0&&(total?<Nutrition meal={total}/>:<p className="muted"><UiText text="部分食物营养待补充"/></p>)}<p className="muted"><UiText text="保存套餐不会改动食物库或已记录的餐食。"/></p>
 </fieldset>{error&&<p role="alert" className="form-error">{<UiText text={error}/>}</p>}</div><LocalizedControl as={SaveBar} dirty={dirty} state={state} saveDisabled={!entries.length || coverBusy} label="保存套餐" onDiscard={onClose}/></form></LocalizedControl>;
}
export function MealPresetLibrary({ createRequest = 0 }: { createRequest?: number }) {
 const [items, setItems] = useState<MealPreset[]>([]), [query, setQuery] = useState(''), [loading, setLoading] = useState(true), [error, setError] = useState(''), [editing, setEditing] = useState<MealPreset | null | undefined>();
 const deletions=useUndoDelete(setError);
 async function refresh(strict = false) { try { setItems(await foodApi<MealPreset[]>('/api/meal-presets')); setError(''); } catch (e) { setError((e as Error).message); if(strict)throw e; } finally { setLoading(false); } }
 useEffect(() => { void refresh(); }, []);
 useEffect(()=>{if(createRequest)setEditing(null);},[createRequest]);
 const match = (value: string) => value.normalize('NFKC').toLowerCase().includes(query.normalize('NFKC').toLowerCase()), visible = items.filter(item => !deletions.pending.some(p=>p.id===item.id)).filter(item => match(item.name) || item.entries.some(entry => match(entry.food.name)));
 return <section className="preset-library"><label className="record-search"><Search size={17} /><LocalizedControl as="input" type="search" aria-label="搜索常吃套餐" placeholder="搜索套餐名称、食物" value={query} onChange={e => setQuery(e.target.value)} /></label>{error && <p role="alert" className="form-error">{<UiText text={error}/>}<button className="quiet" onClick={() => void refresh()}><UiText text="重试"/></button></p>}<div className="food-library-grid">{visible.map(item => { const total = compositionTotals(item.entries); return <article className="food-library-card preset-card" key={item.id}><PresetBackdrop entries={item.entries} /><h2>{<UiText text={item.name}/>}</h2>{total ? <PresetNutrition meal={total} /> : <small className="muted"><UiText text="部分营养待估算"/></small>}<details className="diary-details"><summary>{item.entries.length} <UiText text="项食物 · 查看组成"/></summary><div className="preset-foods">{item.entries.map(entry => <div key={entry.id}><b>{entry.food.name}</b><small>{entry.quantity} {entry.food.basis.unit}</small><FoodPortion entry={entry} /></div>)}</div></details><div className="food-library-actions"><LocalizedControl as="button" className="icon-button" aria-label={'编辑套餐：' + item.name} onClick={() => setEditing(item)}><Pencil size={15} /></LocalizedControl><LocalizedControl as="button" className="icon-button food-library-delete" aria-label={'删除套餐：' + item.name}  onClick={()=>deletions.schedule(item.id,item.name,async()=>{await foodApi('/api/meal-presets',{id:item.id},'DELETE');setItems(values=>values.filter(value=>value.id!==item.id));})}><Trash2 size={15} /></LocalizedControl></div></article>; })}</div>{!visible.length && <p className="empty">{<UiText text={loading ? '正在加载套餐…' : query ? '没有找到套餐' : '新建套餐，或从已记录的餐食中收藏。'}/>}</p>}{editing !== undefined && <PresetEditor key={editing?.id??'new'} item={editing} onClose={() => setEditing(undefined)} onSaved={()=>refresh(true)} />}<UndoDelete pending={deletions.pending} undo={deletions.undo}/></section>;
}
