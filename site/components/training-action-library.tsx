'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useState } from 'react';
import type { Action } from '@/lib/training';
import { artwork, artworkFor, bodyFor, bodyParts, equipmentFor, equipmentTypes } from '@/lib/training-catalog';

export function ActionPicture({ action }: { action: Action }) {
 const item=artworkFor(action);
 return item ? <img className="training-action-thumb" src={`/training/workout-guide/${item.slug}/frame-1.svg`} alt="" loading="lazy"/> : <span className="training-action-thumb training-no-picture" aria-hidden="true">{bodyFor(action).slice(0,1)}</span>;
}
export function ActionDemonstration({ action }: { action: Action }) {
 const item=artworkFor(action);
 if(!item)return null;
 return <figure className="training-demonstration"><LocalizedControl as="img" src={`/training/workout-guide/${item.slug}/frame-1.svg`} alt={item.name+'静态示意'}/><figcaption><b>{<UiText text={item.name}/>}</b><small><a href="https://github.com/bryllim/workout-guide" target="_blank" rel="noreferrer">Workout Guide / Bryl Lim</a> · Everkinetic · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></small></figcaption></figure>;
}
export function ActionArtworkEditor({ value, onChange }: { value: Action; onChange: (p: Partial<Action>)=>void }) {
 return <><div className="training-form-grid"><label><UiText text="部位分类"/><select value={bodyFor(value)} onChange={e=>onChange({bodyPart:e.target.value as Action['bodyPart']})}>{bodyParts.map(x=><option value={x} key={x}>{<UiText text={x}/>}</option>)}</select></label><label><UiText text="器械分类"/><select value={equipmentFor(value)} onChange={e=>onChange({equipmentType:e.target.value as Action['equipmentType']})}>{equipmentTypes.map(x=><option value={x} key={x}>{<UiText text={x}/>}</option>)}</select></label></div><label><UiText text="动作示意"/><select value={value.illustration ?? 'auto'} onChange={e=>onChange({illustration:e.target.value==='auto'?undefined:e.target.value})}><option value="auto"><UiText text="按动作名称匹配"/></option><option value=""><UiText text="不使用示意图"/></option>{artwork.map(x=><option key={x.slug} value={x.slug}>{<UiText text={x.name}/>}</option>)}</select></label><ActionDemonstration action={value}/></>;
}
export function ActionLibrary({ actions, onPick }: { actions: {id:string;action:Action}[];onPick:(id:string,a:Action)=>void }) {
 const[query,setQuery]=useState(''),[body,setBody]=useState('全部'),[equipment,setEquipment]=useState('全部');
 const filtered=actions.filter(({action:a})=>(body==='全部'||bodyFor(a)===body)&&(equipment==='全部'||equipmentFor(a)===equipment)&&`${a.name} ${a.muscle} ${a.equipment} ${bodyFor(a)} ${equipmentFor(a)}`.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="training-action-library"><LocalizedControl as="input" aria-label="搜索动作库" placeholder="搜索动作、部位或器械" value={query} onChange={e=>setQuery(e.target.value)}/><div className="training-action-layout"><LocalizedControl as="nav" aria-label="动作部位分类" className="training-body-filter">{['全部',...bodyParts].map(x=><button type="button" key={x} aria-pressed={body===x} onClick={()=>setBody(x)}>{<UiText text={x}/>}</button>)}</LocalizedControl><div className="training-action-results"><LocalizedControl as="nav" aria-label="动作器械分类" className="training-equipment-filter">{['全部',...equipmentTypes].map(x=><button type="button" key={x} aria-pressed={equipment===x} onClick={()=>setEquipment(x)}>{<UiText text={x}/>}</button>)}</LocalizedControl><small role="status">{filtered.length} <UiText text="个动作"/></small><div className="training-action-grid">{filtered.map(({id,action:a})=><button type="button" className="training-card training-action-card" key={id} onClick={()=>onPick(id,a)}><ActionPicture action={a}/><b>{a.name}</b><small>{<UiText text={bodyFor(a)}/>} · {<UiText text={equipmentFor(a)}/>}</small></button>)}</div>{!filtered.length&&<p className="training-empty"><UiText text="没有符合条件的动作，试试其他分类或新建动作。"/></p>}</div></div></div>;
}
