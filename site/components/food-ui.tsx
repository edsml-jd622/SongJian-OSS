'use client';
import {exitCard} from './studio-motion';
import { confirmInterface } from '@/lib/language';
import { UiText, LocalizedControl } from '@/components/language';
import PhotoSourcePicker from './photo-source-picker';
import PhotoEditor from './photo-editor';
import BlurImage from '@/components/blur-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X, Utensils, Camera, ImagePlus, Minus } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { uploadPreview } from '@/lib/upload-preview';
import { convertFoodQuantity, displayFoodQuantity } from '@/lib/food-units';
import { entryNutrition, type FoodDefinition, type MealEntry } from '@/lib/meal-composition';

export async function foodApi<T = { ok: boolean }>(url: string, body?: unknown, method = 'POST'): Promise<T> {
 const response = await fetch(url, body === undefined ? undefined : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
 const result = await response.json().catch(() => { throw Error('连接暂不可用，请重试；未保存的输入仍保留。'); }) as T & { error?: string };
 if (!response.ok) throw new Error(result.error || '操作失败，请重试。');
 return result;
}
export async function uploadFoodPhoto(file: File) {
 if (file.size > 20 * 1024 * 1024) throw new Error('每张照片请小于 20 MB。');
 const preview = await uploadPreview(file);
 const supported=['image/jpeg','image/png','image/webp'].includes(file.type);
 const body = new FormData(); body.append('file', supported?file:new File([preview],'cover.jpg',{type:'image/jpeg'})); body.append('preview', preview, 'preview.jpg');
 const response = await fetch('/api/upload', { method: 'POST', body }), data = await response.json() as { id: string; error?: string };
 if (!response.ok) throw new Error(data.error || '照片上传失败。');
 return data.id;
}
export function FoodThumbnail({ src }: { src?: string }) {
 return <span className="food-cover">{src ? <BlurImage src={src} alt="" loading="lazy" /> : <Utensils size={22} strokeWidth={1.4} />}</span>;
}
export function FoodCover({ food, src }: { food: FoodDefinition; src?: string }) {
 return <FoodThumbnail src={src ?? (food.coverImageId ? '/api/images/' + food.coverImageId : undefined)}/>;
}
export const foodFormat = (value: number) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value);
function foodMacros(value: NonNullable<FoodDefinition['nutrition']>) {
 return `蛋白质 ${foodFormat(value.protein_g)}g · 碳水 ${foodFormat(value.carbs_g)}g · 脂肪 ${foodFormat(value.fat_g)}g`;
}
export function FoodBasis({ food, showMacros = false }: { food: FoodDefinition; showMacros?: boolean }) {
 return <>
  <small><UiText text="每"/>{foodFormat(food.basis.amount)} {food.basis.unit} · <UiText text={food.nutrition ? `${foodFormat(food.nutrition.calories_kcal)} kcal` : '营养待补充'}/></small>
  {!!food.conversions?.length && <small className="food-unit-equivalence">{food.conversions.map(item=>'1 '+item.unit+' ≈ '+foodFormat(item.basisQuantity)+' '+food.basis.unit).join(' · ')}</small>}
  {showMacros && food.nutrition && <small><UiText text={foodMacros(food.nutrition)}/></small>}
 </>;
}
export function FoodPortion({ entry, calories = true }: { entry: MealEntry; calories?: boolean }) {
 const value = entryNutrition(entry);
 return <small><UiText text={value ? `${calories ? foodFormat(value.calories_kcal) + ' kcal · ' : ''}${foodMacros(value)}` : '营养待估算'}/></small>;
}
export function FoodUnitSelect({ food, unit, onChange, label = '食用单位' }: {
 food: FoodDefinition; unit: string; onChange: (unit: string)=>void; label?: string;
}) {
 if (!food.conversions?.length) return <span>{food.basis.unit}</span>;
 return <LocalizedControl as="select" className="food-unit-select" aria-label={label} value={unit} onChange={event=>onChange(event.target.value)}>
  {[food.basis.unit,...food.conversions.map(item=>item.unit)].map(value=><option key={value} value={value}>{value}</option>)}
 </LocalizedControl>;
}
export function Quantity({ entry, onChange }: { entry: MealEntry; onChange: (quantity: number) => void }) {
 const [selectedUnit,setSelectedUnit] = useState(entry.food.basis.unit);
 const unit = entry.food.conversions?.some(item=>item.unit===selectedUnit) ? selectedUnit : entry.food.basis.unit;
 const quantity = convertFoodQuantity(entry.food,entry.quantity,entry.food.basis.unit,unit);
 const update = (next:number) => onChange(convertFoodQuantity(entry.food,next,unit,entry.food.basis.unit));
 const step = ['g', 'ml'].includes(unit) ? 25 : 1;
 return <div className="food-quantity"><LocalizedControl as="button" type="button" aria-label={'减少' + entry.food.name} disabled={quantity <= step} onClick={() => update(Math.max(0.01, quantity - step))}><Minus size={15} /></LocalizedControl><label><span className="sr-only">{entry.food.name}<UiText text="数量"/></span><LocalizedControl as="input" aria-label={entry.food.name + '数量'} type="number" inputMode="decimal" min="0.01" max="100000" step="any" required value={quantity ? displayFoodQuantity(quantity) : ''} onChange={event => update(Number(event.target.value))} />{!entry.food.conversions?.length&&<span>{unit}</span>}</label>{!!entry.food.conversions?.length&&<FoodUnitSelect food={entry.food} unit={unit} onChange={setSelectedUnit} label={entry.food.name+'食用单位'}/> }<LocalizedControl as="button" type="button" aria-label={'增加' + entry.food.name} disabled={convertFoodQuantity(entry.food,quantity+step,unit,entry.food.basis.unit)>100000} onClick={() => update(quantity + step)}><Plus size={15} /></LocalizedControl></div>;
}
export function FoodSheet({ title, headerExtra, children, onClose, busy = false, dirty = false, className = '' }: { title: string; headerExtra?:ReactNode; children: ReactNode; onClose: () => void; busy?: boolean; dirty?: boolean; className?: string }) {
 const dialog = useRef<HTMLDialogElement>(null), titleId = useRef('food-sheet-' + crypto.randomUUID());
 const headingScroll = useRef({ node: null as HTMLElement | null, top: 0, progress: 0 });
 useEffect(() => { headingScroll.current = { node: null, top: 0, progress: 0 }; dialog.current?.style.setProperty('--heading-collapse', '0'); }, [title]);
 useEffect(() => {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const node = dialog.current, root = document.documentElement, body = document.body, y = window.scrollY;
  const overflow = root.style.overflow, saved = { position: body.style.position, top: body.style.top, width: body.style.width };
  root.style.overflow = 'hidden'; body.style.position = 'fixed'; body.style.top = -y + 'px'; body.style.width = '100%'; node?.showModal();
  return () => { node?.close(); root.style.overflow = overflow; Object.assign(body.style, saved); window.scrollTo(0, y); previous?.focus({ preventScroll: true }); };
 }, []);
 const close = () => { if (!busy && (!dirty || confirmInterface('放弃尚未保存的修改？'))) {const el=dialog.current;if(el?.querySelector('form,input,textarea'))el.close();else exitCard(el,()=>el?.close());} };
 return <dialog ref={dialog} className={'entry-dialog food-sheet ' + className} aria-labelledby={titleId.current} onScrollCapture={event => {
  const target = event.target as HTMLElement;
  if (target.matches('.daily-meal-editor > .form-content')) {
   const previous = headingScroll.current, top = Math.max(0, Math.min(target.scrollTop, target.scrollHeight - target.clientHeight));
   const progress = Math.min(1, Math.max(0, (previous.node === target ? previous.progress : 0) + (top - (previous.node === target ? previous.top : 0)) / 64));
   headingScroll.current = { node: target, top, progress }; event.currentTarget.style.setProperty('--heading-collapse', String(progress));
  }
 }} onClose={event => { event.stopPropagation(); onClose(); }} onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}><header className="food-sheet-heading"><h2 id={titleId.current} tabIndex={-1} ref={node => { node?.setAttribute('autofocus', ''); }}>{title}</h2>{headerExtra}<LocalizedControl as="button" type="button" className="icon-button" disabled={busy} onClick={close} aria-label="关闭面板"><X size={21} /></LocalizedControl></header>{children}</dialog>;
}
export function CoverPicker({ value, onChange, onBusy, hero=false, disabled=false, uploadImage=uploadFoodPhoto, imageUrl=value=>'/api/images/'+value }: {
 value: string | null; onChange: (id: string | null) => void; onBusy: (busy: boolean) => void; hero?: boolean; disabled?: boolean; 
 uploadImage?: (file: File) => Promise<string>; imageUrl?: (value: string) => string;
}) {
 const [state, setState] = useState(''), [busy, setBusy] = useState(false), [draft,setDraft]=useState<File|null>(null);
 async function upload(file:File){setBusy(true);onBusy(true);setState('');try{onChange(await uploadImage(file));}catch(error){setState((error as Error).message);}finally{setBusy(false);onBusy(false);}}
 function select(file:File){
  if(file.size>20*1024*1024){setState('每张照片请小于 20 MB。');return;}
  setState('');setDraft(file);onBusy(true);
 }
 return <><div className={'food-cover-picker'+(hero?' food-editor-cover':'')+(value?' has-cover':'')}>
  {value&&<LocalizedControl as={BlurImage} src={imageUrl(value)} alt="食物封面"/>}
  <LocalizedControl as={PhotoSourcePicker} label={value?'更换封面':'添加封面'} disabled={busy||disabled} onFile={select}>{value?<Camera size={20}/>:<ImagePlus size={20}/>}<span>{<UiText text={busy?'上传中…':value?'更换封面':'添加封面'}/>}</span></LocalizedControl>
  {value&&<button type="button" className="quiet cover-remove" disabled={busy||disabled||!!draft} onClick={()=>onChange(null)}><UiText text="移除封面"/></button>}{state&&<p role="alert" className="form-error">{<UiText text={state}/>}</p>}
 </div>
  {draft&&<PhotoEditor file={draft} onUse={file=>{setDraft(null);void upload(file);}}
   onCancel={()=>{setDraft(null);onBusy(false);}}/>}
 </>;
}
