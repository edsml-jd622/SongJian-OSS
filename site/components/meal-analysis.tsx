'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useState } from 'react';
import { Star, Trash2 } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import ConfirmLibraryFood from './confirm-library-food';
import { SubmitButton } from './motion';
import { foodSchema, hasFoodNutrition, mealEditSchema, nutrients, totals, type Food, type Meal } from '@/lib/meal';
export type Favorite = { id: string; food: Food };
export const blankFood = (): Food => ({ name: '', estimated_grams: 100, calories_kcal: NaN, protein_g: NaN, carbs_g: NaN, fat_g: NaN });
const labels = { estimated_grams: '份量 g', calories_kcal: '热量 kcal', protein_g: '蛋白质 g', carbs_g: '碳水 g', fat_g: '脂肪 g' };
async function mutate(path: string, method: string, data: unknown) {
 const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
 const body = await response.json() as { error?: string }; if (!response.ok) throw new Error(body.error || '保存失败，请重试。');
}
export function Nutrition({ meal }: { meal: Pick<Meal, typeof nutrients[number]> }) {
 return <div className="nutrition">{nutrients.map(key => <div key={key}><b>{Number.isFinite(meal[key]) ? meal[key] : '—'}</b><small>{<UiText text={labels[key]}/>}</small></div>)}</div>;
}
export function FoodRows({ foods, onChange, favorites, onFavorites, scalePortions = false }: { scalePortions?: boolean; foods: Food[]; onChange: (foods: Food[]) => void; favorites: Favorite[]; onFavorites: () => Promise<void> }) {
 return <div className="food-list">{foods.map((food, index) => {
  return <div className="food-row" key={index}><div className="food-row-title"><label><UiText text="食物名称"/><LocalizedControl as="input" aria-label={'食物 ' + (index + 1) + ' 名称'} value={food.name} required maxLength={100} onChange={e => onChange(foods.map((f,i) => i === index ? { ...f, name: e.target.value } : f))} /></label><StarFood food={food} favorites={favorites} onFavorites={onFavorites}/><LocalizedControl as="button" type="button" className="icon-button" aria-label={'移除 ' + (food.name || '食物')} disabled={foods.length === 1} onClick={() => onChange(foods.filter((_,i) => i !== index))}><Trash2 size={16} /></LocalizedControl></div><div className="food-values">{(['estimated_grams', ...nutrients] as const).map(key => <label key={key}>{<UiText text={labels[key]}/>}<LocalizedControl as="input" aria-label={(food.name || '食物 ' + (index + 1)) + ' ' + labels[key]} type="number" inputMode="decimal" required min={key === 'estimated_grams' && scalePortions ? '0.01' : '0'} max="100000" step="any" value={Number.isFinite(food[key]) ? food[key] : ''} onChange={e => onChange(foods.map((f,i) => i === index ? key === 'estimated_grams' && scalePortions && Number(e.target.value) > 0 ? scaleFood(f, Number(e.target.value)) : { ...f, [key]: e.target.value === '' ? NaN : Number(e.target.value) } : f))} /></label>)}</div></div>;
 })}{foods.length < 30 && <button type="button" className="quiet" onClick={() => onChange([...foods, blankFood()])}><Plus size={14} /> <UiText text="添加食物"/></button>}</div>;
}
export function FavoritePicker({ favorites, onAdd, onFavorites }: { favorites: Favorite[]; onAdd: (food: Food) => void; onFavorites: () => Promise<void> }) {
 const [error,setError] = useState(''), [busy,setBusy] = useState<string | null>(null);
 return <div className="favorite-foods"><h4><Star size={16} /> <UiText text="常吃食物"/></h4>{!favorites.length && <p className="muted"><UiText text="展开一餐，点击食物旁的星标即可收藏；也可在下方手动填写。"/></p>}<div className="favorite-list">{favorites.map(item => <div className="favorite-item" key={item.id}><button type="button" className="quiet" onClick={() => onAdd({ ...item.food })}><Plus size={14}/><span>{item.food.name}<small>{item.food.estimated_grams}g · {item.food.calories_kcal} kcal</small></span></button><LocalizedControl as="button" type="button" className="icon-button is-starred" disabled={busy !== null} aria-label={'取消收藏 ' + item.food.name} onClick={async () => { setBusy(item.id); setError(''); try { await mutate('/api/foods','DELETE',{id:item.id}); await onFavorites(); } catch(e) { setError((e as Error).message); } finally { setBusy(null); } }}><Star size={16} fill="currentColor"/></LocalizedControl></div>)}</div>{error && <p className="form-error" role="alert">{<UiText text={error}/>}</p>}</div>;
}
export function scaleFood(food: Food, grams: number): Food {
 if (food.estimated_grams <= 0) return { ...food, estimated_grams: grams };
 return { ...food, estimated_grams: grams, ...Object.fromEntries(nutrients.map(key => [key, Math.round(food[key] * grams / food.estimated_grams * 100) / 100])) } as Food;
}
export function MealAnalysis({ meal, id, onSaved, favorites = [], onFavorites = async () => {} }: { meal: Meal; id?: string; onSaved?: () => Promise<void>; favorites?: Favorite[]; onFavorites?: () => Promise<void> }) {
 const [editing,setEditing] = useState(false), [foods,setFoods] = useState<Food[]>([]), [state,setState] = useState('idle'), [error,setError] = useState('');
 const valid = mealEditSchema.safeParse(foods);
 async function save(e: React.FormEvent) {
  e.preventDefault(); if (state === 'loading') return;
  if (!valid.success) { setError('请填写每种食物的完整营养；整餐总量须不超过 100000。'); return; }
  setState('loading'); setError('');
  try { await mutate('/api/records/' + id,'PATCH',{foods:valid.data}); await onSaved?.(); setEditing(false); setState('idle'); }
  catch(e) { setError((e as Error).message); setState('error'); }
 }
 return <div className="analysis"><h4>{meal.meal_name}<span>{ <UiText text={{low:'低',medium:'中',high:'高'}[meal.confidence]}/>}<UiText text="置信度"/></span></h4><Nutrition meal={editing && valid.success ? totals(valid.data) : meal}/>{editing ? <form onSubmit={save}><fieldset disabled={state === 'loading'}>{!meal.foods.every(hasFoodNutrition) && <p className="muted"><UiText text="旧分析只有整餐总量，请补齐各食物营养后保存；上方暂保留原总量。"/></p>}<FavoritePicker favorites={favorites} onFavorites={onFavorites} onAdd={food => { if (foods.length < 30) setFoods([...foods, food]); }}/><FoodRows foods={foods} onChange={setFoods} favorites={favorites} onFavorites={onFavorites}/>{error && <p role="alert" className="form-error">{<UiText text={error}/>}</p>}<div className="inline-actions"><LocalizedControl as={SubmitButton} state={state} label="保存营养"/><button className="quiet" type="button" onClick={() => setEditing(false)}><UiText text="取消"/></button></div></fieldset></form> : <><div className="food-list">{meal.foods.map((food,index) => <div className="food-readonly" key={index}><div><b>{food.name}</b><small> ≈ {food.estimated_grams}g</small></div>{hasFoodNutrition(food) ? <><span>{food.calories_kcal} <UiText text="kcal · 蛋白质"/>{food.protein_g}<UiText text="g · 碳水"/>{food.carbs_g}<UiText text="g · 脂肪"/>{food.fat_g}g</span>{id && <StarFood food={food} favorites={favorites} onFavorites={onFavorites}/>}</> : <small><UiText text="旧记录未提供单项营养"/></small>}</div>)}</div>{id && <button className="quiet" type="button" onClick={() => { setFoods(meal.foods.map(food => ({...blankFood(),...food}))); setError(''); setState('idle'); setEditing(true); }}><UiText text="修改食物与营养"/></button>}</>}{meal.assumptions.length > 0 && <p className="muted"><UiText text="估计依据："/>{meal.assumptions.join('；')}</p>}{meal.suggestions.length > 0 && <p>{meal.suggestions.join('；')}</p>}</div>;
}
function StarFood({food,favorites,onFavorites}:{food:Food;favorites:Favorite[];onFavorites:()=>Promise<void>}) {
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmOpen,setConfirmOpen]=useState(false);
 const parsed=foodSchema.safeParse(food), found=parsed.success?favorites.find(item=>JSON.stringify(item.food)===JSON.stringify(parsed.data)):undefined;
 const preview=parsed.success&&parsed.data.estimated_grams>0?{version:1 as const,name:parsed.data.name,basis:{amount:parsed.data.estimated_grams,unit:'g'},nutrition:Object.fromEntries(nutrients.map(key=>[key,parsed.data[key]])) as {calories_kcal:number;protein_g:number;carbs_g:number;fat_g:number},coverImageId:null}:null;
 return <><LocalizedControl as="button" type="button" className={'icon-button food-star '+(found?'is-starred':'')} aria-label={(found?'取消收藏 ':'收藏 ')+food.name} aria-pressed={!!found} disabled={busy} onClick={async()=>{
  setError('');
  if(!found){if(!preview){setError('请先填写完整营养和大于 0g 的份量，再添加到食物库。');return;}setConfirmOpen(true);return;}
  setBusy(true);try{await mutate('/api/foods','DELETE',{id:found.id});await onFavorites();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }}><Star size={17} fill={found?'currentColor':'none'}/></LocalizedControl>{error&&<small role="alert">{<UiText text={error}/>}</small>}{confirmOpen&&preview&&parsed.success&&<ConfirmLibraryFood food={preview} onConfirm={()=>mutate('/api/foods','POST',parsed.data)} onAdded={()=>{void onFavorites().catch(()=>setError('已添加到食物库，列表刷新失败，请稍后刷新页面。'));}} onClose={()=>setConfirmOpen(false)}/>}</>;
}
