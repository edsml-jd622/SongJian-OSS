'use client';
import {Trash2,Plus,RotateCcw,Pencil} from 'lucide-react';
import {useLanguage} from './language';
import {useState} from 'react';
import {FoodSheet,foodApi} from './food-ui';
import SaveBar from './save-bar';
import {preparation,scale,type Preparation} from '@/lib/preparation';
import {type LibraryFood} from '@/lib/meal-composition';

const blank=()=>({name:'',amount:0,unit:'g'});
export default function PreparationSheet({item,close,saved}:{item:LibraryFood;close:()=>void;saved:(next:LibraryFood)=>void}){
 const en=useLanguage().language==="en";
 const {food}=item,history=food.preparations??[];
 const [version,setVersion]=useState(0),current=history[version];
 const [editing,setEditing]=useState(!current),[draft,setDraft]=useState<Preparation>(current??{main:food.name.replace(/^(自制)?腌制(的)?/,'')||food.name,grams:500,method:'',rows:[blank()]});
 const [weight,setWeight]=useState(String(draft.grams)),[done,setDone]=useState<number[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[dirty,setDirty]=useState(false);
 const [direction,setDirection]=useState(0);
 function reset(value:string){setDirection(Math.sign(Number(value)-Number(weight)));setWeight(value);setDone([])}
 function patch(change:Partial<Preparation>){setDirty(true);setError('');setDraft({...draft,...change})}
 function row(i:number,change:Partial<Preparation['rows'][number]>){patch({rows:draft.rows.map((r,j)=>i===j?{...r,...change}:r)})}
 const rows=current?scale(current,Number(weight)):[];
 async function save(remove=false){
  if(busy)return;
  let preparations:Preparation[]|null=null;
  if(remove){
   if(!window.confirm((en?"Clear all versions?":"清除全部配方版本？")))return;

  }else{
   const parsed=preparation.safeParse(draft);
   if(!parsed.success)return setError((en?"Enter names, units and quantities (0.001–100000).":"请填写主料、用料、单位和数量（0.001–100000）。"));
   preparations=[parsed.data,...history.filter(h=>JSON.stringify(h)!==JSON.stringify(parsed.data))].slice(0,3);
  }
  setBusy(true);
  try{
   const result=await foodApi<LibraryFood>('/api/foods?preparation=1',{id:item.id,expected:item.revision,preparations},'PATCH');
   saved(result);
   if(remove){close();return}
   setVersion(0);reset(String(draft.grams));setDirty(false);setEditing(false);setError('');
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const numeric={type:'number',min:0.001,max:100000,step:'any',required:true,inputMode:'decimal'} as const;
 return <FoodSheet title={en?"Recipe":"制作配方"} headerExtra={!editing&&current&&
 <div role="status" className="prep-dial" aria-label={`${en?"Added":"已放"} ${done.length} / ${current.rows.length}`}>
 <svg aria-hidden="true" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle cx="20" cy="20" r="17" pathLength="100" strokeDashoffset={100-done.length/current.rows.length*100}/></svg>
 <span>{done.length===current.rows.length?(en?'Done':'已放齐'):`${en?"Added":"已放"} ${done.length} / ${current.rows.length}`}</span>
 </div>} className="prep" busy={busy} dirty={dirty} onClose={close}>
 <form onSubmit={e=>{e.preventDefault();if(editing)void save()}}>
 <div className={editing?'form-content':'form-content prep-view'} key={String(editing)}>

 {editing?<fieldset disabled={busy}>
 <strong>{en?'Main ingredient':'主料'}</strong>
 <div className="prep-base">
 <span>{en?'Per':'每'}</span><input aria-label={en?'Grams of main ingredient':'每多少克主料'} {...numeric} value={draft.grams||''} onChange={e=>patch({grams:Number(e.target.value)})}/>
 <span>{en?'g':'克'}</span><input aria-label={en?'Main ingredient':'主料'} required maxLength={100} placeholder={en?'Main ingredient':'主料'} value={draft.main} onChange={e=>patch({main:e.target.value})}/>
 </div>
 <div className="prep-heading"><strong>{en?'Ingredients':'配料'}</strong>
 <button type="button" className="prep-add" disabled={draft.rows.length>=30} onClick={()=>patch({rows:[...draft.rows,blank()]})}><Plus size={17} aria-hidden="true"/>{en?'Add ingredient':'添加配料'}</button></div>
 {draft.rows.map((r,i)=><div key={i} className="prep-row">
 <input aria-label={(en?'Ingredient':'配料名称')+' '+(i+1)} required placeholder={en?'Ingredient':'配料名称'} maxLength={60} value={r.name} onChange={e=>row(i,{name:e.target.value})}/>
 <div className="prep-quantity"><input aria-label={(en?'Amount':'用量')+' '+(i+1)} placeholder={en?'Amount':'用量'} {...numeric} value={r.amount||''} onChange={e=>row(i,{amount:Number(e.target.value)})}/>
 <input className="prep-unit" aria-label={(en?'Unit':'单位')+' '+(i+1)} required maxLength={12} value={r.unit} onChange={e=>row(i,{unit:e.target.value})}/></div>
 <button type="button" className="prep-remove" aria-label={(en?'Remove ingredient':'移除配料')+' '+(i+1)} disabled={draft.rows.length===1} onClick={()=>patch({rows:draft.rows.filter((_,j)=>j!==i)})}><Trash2 size={18} strokeWidth={1.7} aria-hidden="true"/></button>
 </div>)}

 <label>{(en?"Notes (optional)":"备注（选填）")}<textarea rows={2} maxLength={600} placeholder={(en?"Timing and steps…":"腌制时间、步骤…")} value={draft.method} onChange={e=>patch({method:e.target.value})}/></label>

 {current&&<button type="button" className="quiet" onClick={()=>void save(true)}>{(en?"Clear all versions":"清除全部配方")}</button>}
 </fieldset>:current&&<div className="prep-body">
 <div className="prep-batch"><div className="prep-summary"><h3>{food.name}</h3>
 {history.length===1?<small>{en?"Base":"原配方"} · {current.grams} g</small>:<div className="prep-version"><select aria-label={en?"Recipe version":"配方版本"} value={version} onChange={e=>{const i=Number(e.target.value);setVersion(i);reset(String(history[i].grams))}}>{history.map((h,i)=><option key={i} value={i}>{(en?['Current','Previous','Earlier']:['当前配方','上一版','上两版'])[i]} · {h.grams} g</option>)}</select></div>}
 </div>
 <label className="prep-scale"><span>{en?'Weight':('本次'+(current.main===food.name?'':current.main)+'重量')}</span><span className="prep-scale-field"><input className={weight.length>5?"prep-long-weight":undefined} aria-label={en?'Weight (g)':'本次'+current.main+'重量（克）'} {...numeric} value={weight} onChange={e=>reset(e.target.value)}/><span>g</span></span></label></div>
 {!rows.length&&<p role="alert">{en?"Enter 0.001–100000 g.":"请输入 0.001–100000 克。"}</p>}
 <div className="prep-list" key={version}>{rows.map((r,i)=><label className="prep-check" key={i}><input type="checkbox" checked={done.includes(i)} onChange={e=>setDone(e.target.checked?[...done,i]:done.filter(j=>j!==i))}/><svg className="prep-tick" viewBox="0 0 20 20" aria-hidden="true"><path pathLength="1" d="M5 10.2l3.2 3.2L15 6.7"/></svg><span>{r.name}</span><b><em key={r.display} className={direction>0?'prep-up':direction<0?'prep-down':''}>{r.display}</em> <small>{r.unit}</small></b></label>)}</div>
 {current.method&&<p>{current.method}</p>}
 <div className="prep-tools"><button type="button" className="secondary" onClick={()=>reset(String(current.grams))}><RotateCcw size={16} aria-hidden="true"/>{en?"Restart":"重新开始"}</button>
 <button type="button" className="quiet" onClick={()=>{setDraft(current);setEditing(true)}}><Pencil size={16} aria-hidden="true"/>{en?(version?'Use version':'Edit recipe'):version?'用此版本编辑':'编辑配方'}</button></div>
 </div>}
 </div>
 {error&&<div role="alert" className="form-error">{error}</div>}
 {editing&&<SaveBar dirty={dirty} state={busy?'loading':'idle'} onDiscard={close} label={(en?"Save recipe":"保存配方")}/>}
 </form></FoodSheet>
}
