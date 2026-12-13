'use client';
import {Plus,Trash2} from 'lucide-react';
import { useRef, useState } from 'react';
import { UiText, LocalizedControl } from '@/components/language';
import { refreshAfterSave } from '@/lib/save-feedback';
import { foodDefinitionSchema, type FoodDefinition, type LibraryFood } from '@/lib/meal-composition';
import { displayFoodQuantity, standardFoodFactor } from '@/lib/food-units';
import NutritionFields from './nutrition-fields';
import FoodLabelScanner from './food-label-scanner';
import SaveBar from './save-bar';
import SharedCoverPicker from './shared-food-cover';
import { CoverPicker, FoodSheet, foodApi } from './food-ui';

export default function FoodEditor({ item, onClose, onSaved, onSaveShared, sharedCover }: {
 item: LibraryFood | null; onClose: () => void; onSaved: () => Promise<void>;
 onSaveShared?: (food: FoodDefinition, cover: string | null | undefined) => Promise<unknown>;
 sharedCover?: string;
}) {
 const [name, setName] = useState(item?.food.name || ''), [amount, setAmount] = useState(String(item?.food.basis.amount ?? 100)), [unit, setUnit] = useState(item?.food.basis.unit || 'g');
 const units=['g','ml','份','个','杯（250ml）'];
 const [customUnit,setCustomUnit]=useState(Boolean(item&&!units.includes(item.food.basis.unit)));
 const [nutrition, setNutrition] = useState<FoodDefinition['nutrition']>(item?.food.nutrition ?? null), [cover, setCover] = useState<string | null>(sharedCover ?? item?.food.coverImageId ?? null);
 const [conversions,setConversions] = useState(() => (item?.food.conversions ?? []).map(row=>({
  id:crypto.randomUUID(),unit:row.unit,quantity:String(row.basisQuantity),
 })));
 function setBasisUnit(next: string) {
  const factor = standardFoodFactor(unit,next);
  if (factor && factor!==1) {
   setAmount(value=>value ? displayFoodQuantity(Number(value)*factor) : value);
   setConversions(rows=>rows.map(row=>({...row,quantity:row.quantity ? displayFoodQuantity(Number(row.quantity)*factor) : ''})));
  }
  setUnit(next);
 }
 const [valid,setValid]=useState(true),[scanning,setScanning]=useState(false),[nutritionSeed,setNutritionSeed]=useState({value:item?.food.nutrition??null,revision:0});
 const [state, setState] = useState('idle'), [uploading, setUploading] = useState(false), [error, setError] = useState(''), [nutritionDirty, setNutritionDirty] = useState(false);
 const baseline=useRef({name,amount,unit,nutrition,cover,conversions}), draft={name,amount,unit,nutrition,cover,conversions};
 const changes=(Object.keys(draft) as (keyof typeof draft)[]).filter(key=>key==='nutrition'?(nutritionDirty||JSON.stringify(nutrition)!==JSON.stringify(baseline.current.nutrition)):JSON.stringify(draft[key])!==JSON.stringify(baseline.current[key])).length, dirty=changes>0;
 async function save(event: React.FormEvent) {
  event.preventDefault(); if (state === 'loading' || uploading || scanning) return;
  if (!valid) { setError('请填写三项有效数值以计算第四项，或全部留空。'); return; }
  const parsed = foodDefinitionSchema.safeParse({ ...(item?.food.facts && item.food.basis.unit===unit && item.food.basis.amount===Number(amount) && JSON.stringify(item.food.nutrition)===JSON.stringify(nutrition)?{facts:item.food.facts}:{}),version: 1, name, basis: { amount: Number(amount), unit }, ...(conversions.length ? {conversions:conversions.map(row=>({unit:row.unit,basisQuantity:Number(row.quantity)}))}:{}), nutrition, coverImageId: onSaveShared ? null : cover });
  if (!parsed.success) { setError(parsed.error.issues.find(issue=>issue.path[0]==='conversions')?.message || '请检查名称、基准数量和单位；数值须有效且不超过 100000。'); return; }
  setState('loading'); setError('');
  try { if (onSaveShared) await onSaveShared(parsed.data, cover === (sharedCover ?? null) ? undefined : cover); else await foodApi('/api/foods', item ? { id: item.id, expected: item.revision, food: parsed.data } : parsed.data, item ? 'PATCH' : 'POST'); setState('success'); if(!await refreshAfterSave(onSaved,setError))return; await new Promise(resolve=>setTimeout(resolve,650)); onClose(); } catch (reason) { setError((reason as Error).message); setState('error'); }
 }
 return <LocalizedControl as={FoodSheet} className="food-editor-sheet tidy-food" title={item ? '编辑食物' : '新建食物'} onClose={onClose} busy={state === 'loading' || uploading || scanning} dirty={state !== 'success' && dirty}><form onSubmit={save}><div className="form-content">{!item&&<FoodLabelScanner disabled={state==='loading'||state==='success'||uploading} onBusy={setScanning} onApply={value=>{if(value.name)setName(current=>current.trim()?current:value.name!);setAmount(String(value.basis.amount));setUnit(value.basis.unit);setCustomUnit(false);setNutrition(value.nutrition);setNutritionSeed(seed=>({value:value.nutrition,revision:seed.revision+1}));setNutritionDirty(true);setValid(true);}}/>}<div className="food-identity"><strong><UiText text="食物名称"/></strong>{onSaveShared ? <SharedCoverPicker hero value={cover} onChange={setCover} onBusy={setUploading} disabled={scanning||state==='loading'||state==='success'}/> : <CoverPicker hero value={cover} onChange={setCover} onBusy={setUploading} disabled={scanning||state==='loading'||state==='success'}/>}</div><fieldset disabled={state === 'loading' || state === 'success' || scanning}><label><LocalizedControl as="input" aria-label="食物名称" required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="例如：纯牛奶（250ml / 杯）" /></label><div className="food-basis-editor"><span><UiText text="营养成分"/></span><b><UiText text="每"/></b><LocalizedControl as="input" aria-label="基准数量" type="number" inputMode="decimal" required min="0.01" max="100000" step="any" value={amount} onChange={e => setAmount(e.target.value)} /><LocalizedControl as="select" aria-label="计量单位" required value={customUnit?'__custom':unit} onChange={e=>{const custom=e.target.value==='__custom';setCustomUnit(custom);setBasisUnit(custom?'':e.target.value);}}>{units.map(value=><option key={value} value={value}>{<UiText text={value}/>}</option>)}<option value="__custom"><UiText text="自定义单位"/></option></LocalizedControl>{customUnit&&<LocalizedControl as="input" aria-label="自定义单位" required maxLength={20} placeholder="例如：碗" value={unit} onChange={e=>setBasisUnit(e.target.value)}/>}</div><NutritionFields key={nutritionSeed.revision} onDirtyChange={setNutritionDirty} initial={nutritionSeed.value} onChange={(value,complete)=>{setNutrition(value);setValid(complete);}}/>
 <LocalizedControl as="section" className="food-unit-conversions" aria-label="单位换算">
  <div className="food-edit-tools"><h3><UiText text="单位换算"/></h3><button type="button" className="food-mini-action" disabled={conversions.length>=12} onClick={()=>setConversions(rows=>[...rows,{id:crypto.randomUUID(),unit:'',quantity:''}])}><Plus size={17}/><UiText text="添加换算单位"/></button></div>
  {conversions.map((row,index)=><div className="food-unit-conversion" key={row.id}>
   <label><UiText text="自定义单位（1 个）"/><LocalizedControl as="input" aria-label={'换算单位 '+(index+1)} required maxLength={20} placeholder="例如：杯" value={row.unit}
    onChange={e=>setConversions(rows=>rows.map(value=>value.id===row.id?{...value,unit:e.target.value}:value))}/></label>
   <label><UiText text="约等于"/>{' '+(unit||'基准单位')}<LocalizedControl as="input" aria-label={'对应基准数量 '+(index+1)} required type="number" inputMode="decimal" min="0.000001" max="100000" step="any" placeholder="例如：300" value={row.quantity}
    onChange={e=>setConversions(rows=>rows.map(value=>value.id===row.id?{...value,quantity:e.target.value}:value))}/></label>
   <LocalizedControl as="button" type="button" className="food-mini-action" aria-label={'移除换算单位 '+(index+1)} onClick={()=>setConversions(rows=>rows.filter(value=>value.id!==row.id))}><Trash2 size={18} aria-hidden="true"/></LocalizedControl>
  </div>)}

 </LocalizedControl>
 </fieldset>{error && <p role="alert" className="form-error">{<UiText text={error}/>}</p>}</div><LocalizedControl as={SaveBar} dirty={dirty} changes={changes} state={state} disabled={uploading||scanning} onDiscard={onClose} label="保存食物">{!nutrition&&<UiText text="全部营养留空可稍后补充"/>}</LocalizedControl></form></LocalizedControl>;
}
