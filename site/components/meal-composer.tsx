'use client';
import { refreshAfterSave } from '@/lib/save-feedback';
import { UiText, LocalizedControl } from '@/components/language';
import BlurImage from '@/components/blur-image';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ImagePlus, X, Pencil } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { applyMealAnalysis, compositionSchema, compositionTotals, type MealEntry, type SavedComposition } from '@/lib/meal-composition';
import { deviceToday, diaryComposition, initialMealAi, mealName, mealNames, recommendedMeal } from '@/lib/meal-diary';
import { recordRevision, type LifeRecord } from '@/lib/record';
import { FoodSheet, FoodPortion, foodApi, foodFormat, uploadFoodPhoto, CoverPicker } from './food-ui';
import SaveBar from './save-bar';
import { Toggle } from './motion';
import { Nutrition } from './meal-analysis';
import FoodEdit from './meal-food-edit';
import MealFoodPicker from './meal-food-picker';
export function MealCompositionView({value,onEdit}:{value:SavedComposition;onEdit?:()=>void}) {
 return <div className="composition-view">{value.entries.map(entry=><div className="diary-food-row" key={entry.id}><div><b>{entry.food.name}</b><small>{foodFormat(entry.quantity)} {entry.food.basis.unit}</small><FoodPortion entry={entry}/></div></div>)}<button className="secondary" onClick={onEdit}><UiText text="编辑餐食"/></button></div>;
}
type Props={record?:LifeRecord;initialDate?:string;initialMeal?:string;reanalyze?:boolean;compositionReady:boolean;pending?:boolean;onClose:()=>void;onSaved:()=>Promise<void>;onLegacy?:()=>void};
export default function MealComposer({record,initialDate,initialMeal,reanalyze=false,compositionReady,pending=false,onClose,onSaved}:Props) {
 const detail=record?JSON.parse(record.detail):{},initialRef=useRef<SavedComposition|null>(null);
 if(!initialRef.current)initialRef.current=diaryComposition(record);const initial=initialRef.current;
 const [entries,setEntries]=useState<MealEntry[]>(()=>initial.proposals?applyMealAnalysis({version:1,entries:initial.entries,analysisImageIds:initial.analysisImageIds},{version:1,proposals:initial.proposals,assumptions:initial.assumptions||[]}).entries:structuredClone(initial.entries));
 const sharedRefs = useRef<Record<string, string>>(detail.sharedFoodRefs ?? {});
 const [images,setImages]=useState<string[]>(initial.analysisImageIds),[cover,setCover]=useState<string|null>(record?.imageId||null),[title,setTitle]=useState(record?mealName(record.title):initialMeal||recommendedMeal()),[date,setDate]=useState(record?.date||initialDate||deviceToday()),[notes,setNotes]=useState<string>(detail.notes||''),[ai,setAi]=useState(initialMealAi(record?detail:undefined,reanalyze));
 const libraryPending: string[] = Array.isArray(detail.mealLibraryPending) ? detail.mealLibraryPending : [];
 const [resolvedLibrary,setResolvedLibrary] = useState(false);
 const [pickerMounted,setPickerMounted]=useState(false);
 const listRef=useRef<HTMLDivElement>(null), addSurface=useRef<HTMLElement>(null), addTrigger=useRef<HTMLButtonElement>(null), arrival=useRef<{ ids:string[]; origin?:DOMRect }|null>(null), flights=useRef(new Set<Animation>());
 const [picker,setPicker]=useState(false),[pickerBusy,setPickerBusy]=useState(false),[state,setState]=useState('idle'),[error,setError]=useState(''),[uploading,setUploading]=useState(false),[editing,setEditing]=useState<MealEntry|null>(null),[subDirty,setSubDirty]=useState(false);
 const baseline=useRef({entries,images,cover,title,date,notes,ai,resolvedLibrary});
 const draft={entries,images,cover,title,date,notes,ai,resolvedLibrary}, changes=(Object.keys(draft) as (keyof typeof draft)[]).filter(key=>JSON.stringify(draft[key])!==JSON.stringify(baseline.current[key])).length, dirty=changes>0;
 const id=useRef(record?.id||crypto.randomUUID()),total=libraryPending.length&&!resolvedLibrary?null:compositionTotals(entries),busy=(state==='loading'||state==='success')||uploading||pickerBusy;
 const cleared=!!record&&baseline.current.entries.length>0&&!entries.length&&!reanalyze;
 const analyze=ai&&!cleared&&!!((record&&reanalyze)||notes.trim()||images.length||entries.some(e=>e.food.nutrition===null));
 useEffect(() => () => { flights.current.forEach(animation => animation.cancel()); }, []);
 useLayoutEffect(() => {
  const next = arrival.current; arrival.current = null;
  if (!next || motionPreference().matches) return;
  listRef.current?.querySelectorAll<HTMLElement>('[data-entry-id]').forEach(row => {
   if (!next.ids.includes(row.dataset.entryId || '')) return;
   const pane = row.closest<HTMLElement>('.form-content');
   if (pane && next.ids[0] === row.dataset.entryId) {
    const box = row.getBoundingClientRect(), viewport = pane.getBoundingClientRect();
    if (box.top < viewport.top + 12 || box.bottom > viewport.bottom - 12) pane.scrollTop += box.top - viewport.top - 12;
   }
   const target = row.getBoundingClientRect(), source = next.origin;
   row.classList.add('is-arriving');
   const animation = row.animate([
    { transform: source ? 'translate(' + (source.left-target.left) + 'px,' + (source.top-target.top) + 'px) scale(' + source.width/Math.max(1,target.width) + ',.7)' : 'translateY(36px)', opacity: .35 },
    { transform: 'translate(0,0) scale(1)', opacity: 1 }
   ], { duration: 520, delay: next.ids.indexOf(row.dataset.entryId || '') * 45, easing: 'cubic-bezier(.22,.8,.3,1)' });
   flights.current.add(animation);
   void animation.finished.catch(() => {}).finally(() => { row.classList.remove('is-arriving'); flights.current.delete(animation); });
  });
 }, [entries]);
 function receiveEntries(values:MealEntry[], origin?:DOMRect, refs?:Record<string,string>) {
  const existing = new Set(entries.map(entry => entry.id));
  if (refs) Object.assign(sharedRefs.current, refs);
  arrival.current = { ids: values.filter(entry => !existing.has(entry.id)).map(entry => entry.id), origin };
  setEntries(values);
 }
 function showPicker() { setPickerMounted(true); setPicker(true); }
 function hidePicker() {
  if (pickerBusy) return;
  const restore = addSurface.current?.contains(document.activeElement);
  setPicker(false);
  if (restore) requestAnimationFrame(() => addTrigger.current?.focus({preventScroll:true}));
 }
 function addManual() {
  if(entries.length>=30){setError('一餐最多30项食物。');return;}
  setEditing({id:crypto.randomUUID(),foodId:null,food:{version:1,name:'',basis:{amount:100,unit:'g'},nutrition:null,coverImageId:null},quantity:100});
 }
 async function save(event:React.FormEvent) {
  event.preventDefault();if(busy||pending||editing)return;
  const checked=compositionSchema.safeParse({version:1,entries,analysisImageIds:images});if(!checked.success){setError('请检查数量与营养，本餐最多30项食物。');return;}
  if(analyze&&!compositionReady){setError('AI 当前未就绪，请关闭 AI 分析后保存，或稍后再试。');return;}
  const sharedFoodRefs = Object.fromEntries(entries.flatMap(entry => sharedRefs.current[entry.id] ? [[entry.id, sharedRefs.current[entry.id]]] : []));
  setState('loading');setError('');try{await foodApi('/api/meals',{id:id.current,title,date,notes,composition:checked.data,...(resolvedLibrary?{resolveLibraryPending:true}:{}),...(Object.keys(sharedFoodRefs).length?{sharedFoodRefs}:{}),analyze,aiEnabled:ai,reanalyze:!!record&&analyze,editorVersion:2,coverImageId:cover,...(record?{expected:await recordRevision(record)}:{})});setState('success');if(!await refreshAfterSave(onSaved,setError))return;await new Promise(resolve=>setTimeout(resolve,650));onClose();}catch(e){setError((e as Error).message);setState('error');}
 }
 return <LocalizedControl as={FoodSheet} title={editing?'编辑食物':record?reanalyze?'重新分析餐食':'编辑餐食':'记录饮食'} onClose={onClose} busy={state==='loading'||uploading||pickerBusy} dirty={state!=='success'&&(dirty||subDirty)}><form className="daily-meal-editor" onSubmit={save} onChange={()=>{if(editing)setSubDirty(true);}}>{editing?<FoodEdit key={editing.id} entry={editing} reason={initial.entryReasons?.[editing.id]} onBack={()=>{setEditing(null);setSubDirty(false);}} onRemove={()=>{setEntries(values=>values.filter(e=>e.id!==editing.id));setEditing(null);setSubDirty(false);}} onDone={value=>{receiveEntries(entries.some(e=>e.id===value.id)?entries.map(e=>e.id===value.id?value:e):[...entries,value]);setEditing(null);setSubDirty(false);}}/>:<><div className="form-content meal-composition-form"><fieldset disabled={busy||pending}><div className="meal-meta"><label><UiText text="餐次"/><LocalizedControl as="select" aria-label="餐次" value={title} onChange={e=>setTitle(e.target.value)}>{mealNames.map(name=><option value={name} key={name}>{<UiText text={name}/>}</option>)}</LocalizedControl></label><label><UiText text="记录日期"/><LocalizedControl as="input" aria-label="记录日期" type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label></div><section className="draft-nutrition"><h3><UiText text="本餐营养合计"/></h3>{total?<Nutrition meal={total}/>:<p className="muted">{<UiText text={entries.length?'部分食物营养待估算':'添加食物后自动计算'}/>}</p>}</section><div className="meal-section-heading"><h3><UiText text="食物清单"/><span>{entries.length} <UiText text="项"/></span></h3></div><div className="draft-food-list" ref={listRef}>{entries.map(entry=><button type="button" className="draft-food-row" data-entry-id={entry.id} key={entry.id} onClick={()=>setEditing(entry)}><div><b>{entry.food.name}</b><small>{foodFormat(entry.quantity)} {entry.food.basis.unit}</small><FoodPortion entry={entry}/></div><Pencil size={16}/></button>)}</div><section ref={addSurface} className={'meal-add-surface '+(picker?'is-open':'')}><button ref={addTrigger} type="button" className="add-food-wide" aria-expanded={picker} tabIndex={picker?-1:0} aria-hidden={picker} onClick={showPicker}><Plus size={16}/> <UiText text="添加食物"/></button><div className={'food-picker-expansion '+(picker?'is-open':'')} inert={!picker} aria-hidden={!picker}><div>{pickerMounted&&<MealFoodPicker entries={entries} onEntries={receiveEntries} onManual={addManual} onBusy={setPickerBusy} onCollapse={hidePicker} active={picker}/>}</div></div></section><section className="meal-ai-controls"><div><b><UiText text="AI 分析"/></b><LocalizedControl as={Toggle} label="AI 分析" checked={ai} onChange={()=>{setAi(!ai);}}/></div><small>{<UiText text={cleared?'本餐食物已清空，保存时不重新分析旧照片。':ai?record?'保存后重新估算 AI 食物，保留手动修改和食物库项目。':'保存后根据照片和简介补充食物，已有项目不重复计算。':'仅保存当前食物与简介。'}/>}</small></section><label className="meal-description"><UiText text="餐食简介"/><LocalizedControl as="textarea" aria-label="餐食简介" rows={3} maxLength={10000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="例如：一碗牛肉面，少油。已添加鸡蛋，不重复计算。"/></label>{libraryPending.length>0&&<div className="meal-description"><p><UiText text="待补全的食物"/> · {libraryPending.join('、')}</p><label><input type="checkbox" checked={resolvedLibrary} onChange={event=>setResolvedLibrary(event.target.checked)}/> <UiText text="我已补齐食物和用量"/></label></div>}<div className="analysis-photo-strip">{images.map((image,index)=><div key={image} className="analysis-photo-item"><LocalizedControl as={BlurImage} src={'/api/images/'+image} alt={'餐食照片 '+(index+1)}/><LocalizedControl as="button" type="button" className="icon-button" aria-label={'移除照片 '+(index+1)} onClick={()=>{setImages(values=>values.filter(id=>id!==image));}}><X size={14}/></LocalizedControl></div>)}{images.length<6&&<label className="analysis-photo-add"><ImagePlus size={23}/><span>{<UiText text={uploading?'上传中…':'上传照片'}/>}</span><LocalizedControl as="input" type="file" aria-label="上传分析照片" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={async e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length+images.length>6){setError('最多6张照片。');return;}setUploading(true);setError('');try{for(const file of files){const image=await uploadFoodPhoto(file);setImages(values=>[...values,image]);setCover(value=>value||image);}}catch(e){setError((e as Error).message);}finally{setUploading(false);}}}/></label>}</div><details className="diary-details"><summary><UiText text="餐食封面"/></summary><CoverPicker value={cover} onChange={value=>{setCover(value);}} onBusy={setUploading}/><small><UiText text="封面可单独设置，不会自动发送给 AI。"/></small></details></fieldset>{pending&&<p className="muted"><UiText text="AI 正在分析，请完成后再编辑。"/></p>}{!compositionReady&&analyze&&<p className="muted"><UiText text="AI 暂未就绪，可关闭开关后保存。"/></p>}{error&&<p role="alert" className="form-error">{<UiText text={error}/>}</p>}</div><LocalizedControl as={SaveBar} dirty={dirty} changes={changes} state={state} disabled={state==='loading'||uploading||pickerBusy||pending} onDiscard={onClose} label={analyze?record?'保存并重新分析':'保存并分析':'保存餐食'}/></>}</form></LocalizedControl>;
}

import {motionPreference} from "./site-motion";
