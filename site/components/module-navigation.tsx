'use client';

import { useEffect,useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus,X,type LucideIcon } from 'lucide-react';
import { LocalizedControl,UiText } from './language';
import SpaceThemeIcon from './space-theme-icon';

type Item<T extends string>={id:T;name:string;icon:LucideIcon};
export type ModuleNavigationAdd={onAdd:()=>void;addLabel:string;addDisabled?:boolean;addExpanded?:boolean;addDialog?:boolean};
type Props<T extends string>={
 label:string;items:readonly Item<T>[];value:T;onChange:(value:T)=>void;portal?:boolean;disabled?:boolean;
} & (
 ModuleNavigationAdd
 | {onAdd?:undefined;addLabel?:never;addDisabled?:never;addExpanded?:never;addDialog?:never}
);

export default function ModuleNavigation<T extends string>({label,items,value,onChange,onAdd,addLabel,addDisabled,addExpanded,addDialog=true,portal,disabled}:Props<T>){
 const [host,setHost]=useState<HTMLElement|null>(null);
 useEffect(()=>{if(portal)setHost(document.getElementById('private-module-navigation'));},[portal]);
 const AddIcon=addExpanded?X:Plus;
 const nav=<LocalizedControl as="nav" className={onAdd?'meal-bottom-nav':'meal-bottom-nav meal-bottom-nav--compact'} aria-label={label}>
  <div className="meal-nav-capsule">
   {items.map(item=><button key={item.id} type="button" aria-current={value===item.id?'page':undefined} disabled={disabled} onClick={()=>onChange(item.id)}>
    <SpaceThemeIcon slot={item.id} fallback={item.icon} size={22} strokeWidth={value===item.id?2:1.65}/><span><UiText text={item.name}/></span>
   </button>)}
  </div>
  {onAdd&&<LocalizedControl as="button" type="button" className="meal-nav-add" aria-label={addLabel} title={addLabel}
   aria-haspopup={addDialog&&addExpanded===undefined?'dialog':undefined} aria-expanded={addExpanded} disabled={disabled||addDisabled} onClick={onAdd}>
   <span className="meal-nav-add-circle"><SpaceThemeIcon slot={addExpanded?'close':'add'} fallback={AddIcon} size={26} strokeWidth={2}/></span>
  </LocalizedControl>}
 </LocalizedControl>;
 return portal?(host?createPortal(nav,host):null):nav;
}
