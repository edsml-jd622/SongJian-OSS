'use client';
import {useEffect} from 'react';

// One transient request survives lazy loading, never a reload or a module change.
let pending: {name:string; until:number}|undefined;
export function requestSetting(name:string){
 pending=name?{name,until:Date.now()+15000}:undefined;
 window.dispatchEvent(new Event('sj-setting'));
}
export function useSetting(name:string,show:()=>void,ready=true){
 useEffect(()=>{
  if(!ready)return;
  function handle(){
   if(pending?.name!==name||pending.until<Date.now())return;
   pending=undefined;
   show();
  }
  window.addEventListener('sj-setting',handle);
  handle();
  return ()=>window.removeEventListener('sj-setting',handle);
 },[name,show,ready]);
}
