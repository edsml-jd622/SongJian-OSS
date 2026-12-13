export function preferenceKey(base:string){
 const scope=document.documentElement.dataset.sjScope;
 return scope?base+'.'+encodeURIComponent(scope):base
}
const key='sj-reduce-motion';
export function forced(){
 try{return (localStorage.getItem(preferenceKey(key))??localStorage.getItem(key))==='1'}catch{return false}
}
export function applyMotion(reduce=forced()){
 document.documentElement.toggleAttribute('data-sj-still',reduce);
 window.dispatchEvent(new Event('sj-motion'));
}
export function saveMotion(reduce:boolean){
 try{localStorage.setItem(preferenceKey(key),reduce?'1':'0')}catch{/* current tab only */}
 applyMotion(reduce);
}
export function motionPreference(){
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');
 return {
  get matches(){return media.matches||document.documentElement.hasAttribute('data-sj-still')},
  addEventListener(type:'change',fn:()=>void){media.addEventListener(type,fn);window.addEventListener('sj-motion',fn)},
  removeEventListener(type:'change',fn:()=>void){media.removeEventListener(type,fn);window.removeEventListener('sj-motion',fn)}
 };
}
