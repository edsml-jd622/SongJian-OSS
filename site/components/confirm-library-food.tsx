'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import type { FoodDefinition } from '@/lib/meal-composition';
import { FoodBasis, FoodCover, FoodSheet, foodFormat } from './food-ui';
import { SubmitButton } from './motion';

export default function ConfirmLibraryFood({ food, onConfirm, onAdded, onClose }: { food: FoodDefinition; onConfirm: () => Promise<void>; onAdded?: () => void; onClose: () => void }) {
 const [state, setState] = useState('idle'), [error, setError] = useState('');
 const submitted = useRef(false);
 async function confirm(event: React.FormEvent) {
  event.preventDefault(); if (submitted.current) return;
  submitted.current = true; setState('loading'); setError('');
  try { await onConfirm(); }
  catch (reason) { submitted.current = false; setState('error'); setError((reason as Error).message); return; }
  setState('success'); onAdded?.();
 }
 if (typeof document === 'undefined') return null;
 // This can open from an existing editor form: keep the confirmation form
 // outside it so its submit cannot also submit the meal or nutrition editor.
 return createPortal(<LocalizedControl as={FoodSheet} className="library-confirm-sheet" title="添加到食物库" onClose={onClose} busy={state === 'loading'}>
  <form className="library-food-confirm" onSubmit={confirm}>
   <div className="form-content">
    <div className="library-confirm-heading"><FoodCover food={food} /><div><h3>{food.name}</h3><FoodBasis food={food} /></div></div>
    {food.nutrition ? <dl className="library-confirm-nutrition">{(['calories_kcal','protein_g','carbs_g','fat_g'] as const).map((key,index) => <div key={key}><dt>{<UiText text={['热量','蛋白质','碳水','脂肪'][index]}/>}</dt><dd>{foodFormat(food.nutrition![key])}<small>{index === 0 ? ' kcal' : ' g'}</small></dd></div>)}</dl> : <p className="muted"><UiText text="营养尚未补全，可添加后在食物库中补充。"/></p>}
    <p className="muted"><UiText text="保存以上基准数量对应的营养，之后添加到餐食时按份量换算。"/></p>
    {error && <p className="form-error" role="alert">{<UiText text={error}/>}</p>}
    {state === 'success' && <p className="library-confirm-success" role="status"><Check size={18} /><UiText text="已添加到食物库"/></p>}
   </div>
   <div className="meal-composer-footer">{state === 'success' ? <><a className="text-link" href="/space/foods" target="_blank" rel="noreferrer"><UiText text="查看食物库"/></a><button type="button" className="primary" onClick={onClose}><UiText text="完成"/></button></> : <><button type="button" className="secondary" disabled={state === 'loading'} onClick={onClose}><UiText text="取消"/></button><LocalizedControl as={SubmitButton} state={state} label="添加到食物库" /></>}</div>
  </form>
 </LocalizedControl>, document.body);
}
