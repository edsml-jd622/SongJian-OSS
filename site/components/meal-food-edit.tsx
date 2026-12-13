'use client';
import PortionSlider from './portion-slider';
import { confirmInterface } from '@/lib/language';
import { UiText, useLanguage, LocalizedControl } from '@/components/language';
import { useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { foodDefinitionSchema, entryNutrition, type MealEntry } from '@/lib/meal-composition';
import { FoodPortion } from './food-ui';
import SaveBar from './save-bar';

export default function FoodEdit({ entry, onDone, onRemove, onBack, reason }: { entry: MealEntry; onDone: (e: MealEntry) => void; onRemove: () => void; onBack: () => void; reason?: string }) {
 const en=useLanguage().language==='en';
 const [value,setValue]=useState(()=>structuredClone(entry));
 const [unit,setUnit]=useState(entry.food.basis.unit);
 const [error,setError]=useState('');
 const manual=!entry.foodId && !entry.food.nutrition && !entry.food.conversions?.length;
 const dirty=JSON.stringify(value)!==JSON.stringify(entry);
 const back=()=>{if(!dirty||confirmInterface('放弃尚未保存的食物修改？'))onBack()};
 return <><div className="form-content meal-food-editor">
 <div className="food-edit-tools">
 <strong>{manual?'食物名称':entry.food.name}</strong>
 <button type="button" className="food-mini-action" onClick={back}><ArrowLeft size={16}/><UiText text="返回餐食"/></button>
 </div>
 {manual&&<input aria-label="食物名称" required maxLength={100} placeholder="食物名称" value={value.food.name} onChange={e=>setValue({...value,food:{...value.food,name:e.target.value}})}/>}
 <PortionSlider key={unit} food={value.food} unit={unit} value={value.quantity}
  onUnit={setUnit} manual={manual?next=>setValue(v=>({...v,food:{...v.food,basis:{...v.food.basis,unit:next}}})):undefined}
  onChange={quantity=>setValue(v=>({...v,quantity}))}/>
 <section className="portion-preview" aria-live="polite">
 <b>{en?'This portion':'本次摄入'}</b>
 {value.quantity>0?<FoodPortion entry={value}/>:<small>{en?'Enter a portion':'请填写食用量'}</small>}
 </section>
 {reason && <details className="diary-details"><summary><UiText text="数据来源与估算依据"/></summary><p>{reason}</p></details>}{error && <p role="alert" className="form-error">{<UiText text={error}/>}</p>}{entry.food.name&&<button type="button" className="food-mini-action danger" onClick={onRemove}><Trash2 size={15} /> <UiText text="删除食物"/></button>}</div><LocalizedControl as={SaveBar} dirty={dirty} state={error?'error':'idle'} onDiscard={onBack} label="应用到本餐" onSave={() => {
  const parsed = foodDefinitionSchema.safeParse(value.food), nutrition = entryNutrition(value);
  if (!parsed.success || !Number.isFinite(value.quantity) || value.quantity <= 0 || value.quantity > 100000 || (nutrition && Object.values(nutrition).some(n => !Number.isFinite(n) || n > 100000))) { setError(en?'Check the portion and food details.':manual?'请检查名称、单位和食用量。':'请检查食用量。'); return; }
  onDone({ ...value, food: parsed.data });
 }} ><UiText text="修改将随餐食一起保存"/></LocalizedControl></>;
}
