const common=['哑铃卧推','杠铃卧推','平板支撑','罗马尼亚硬拉','高位下拉','坐姿划船','引体向上','哑铃弯举','杠铃深蹲','哑铃肩推','绳索下压','俯卧撑','保加利亚分腿蹲'];
// Only propose a one-character spelling change. Never alter amounts, units or the draft silently.
export function voiceSuggestions(text:string,names:string[]){
 const suggestions:{from:string;to:string;at:number}[]=[];
 for(const to of new Set([...names,...common])){
  if(!/^[\p{Script=Han}a-zA-Z]{3,24}$/u.test(to)||text.includes(to))continue;
  for(let at=0;at<=text.length-to.length;at++){
   let diff=0;
   for(let i=0;i<to.length&&diff<2;i++)if(to[i]!==text[at+i])diff++;
   if(diff!==1)continue;
   const from=text.slice(at,at+to.length);
   if(!/^[\p{Script=Han}a-zA-Z]+$/u.test(from)||/[零一二两三四五六七八九十百千万亿克斤升秒组次]/.test(from+to))continue;
   if(/^[A-Za-z]+$/.test(to)&&/[A-Za-z]/.test((text[at-1]||'')+(text[at+to.length]||'')))continue;
   suggestions.push({from,to,at});break;
  }
  if(suggestions.length===3)break;
 }
 return suggestions;
}

export function learnedWords(scope:string):[string,string][]{
 try{return JSON.parse(localStorage.getItem('voice-edits.'+scope)||'[]').filter((p:unknown)=>Array.isArray(p)&&p.length===2&&p.every(w=>typeof w==='string'&&/^[\p{Script=Han}A-Za-z]{2,16}$/u.test(w)))}catch{return []}
}
export function learnWord(scope:string,from:string,to:string){
 if(from===to||![from,to].every(w=>/^[\p{Script=Han}A-Za-z]{2,16}$/u.test(w)&&!/[零一二两三四五六七八九十百千万亿克斤升秒组次]/.test(w)))return;
 try{localStorage.setItem('voice-edits.'+scope,JSON.stringify([[from,to],...learnedWords(scope).filter(p=>p[0]!==from)].slice(0,80)))}catch{}
}
export function learnEdit(scope:string,before:string,after:string,names:string[]){
 if(!before||before===after)return;
 for(const to of names){
  const at=after.indexOf(to);
  if(at<0)continue;
  const end=after.slice(at+to.length);
  if(before.startsWith(after.slice(0,at))&&before.endsWith(end)){
   const from=before.slice(at,before.length-end.length);
   if(Math.abs(from.length-to.length)<=1)learnWord(scope,from,to);
  }
 }
 if(before.length===after.length){
  let i=0;while(before[i]===after[i])i++;
  let j=before.length;while(before[j-1]===after[j-1])j--;
  if(j-i<=2)learnWord(scope,before.slice(Math.max(0,i-1),j+1),after.slice(Math.max(0,i-1),j+1));
 }
}
export function personalSuggestions(text:string,names:string[],scope:string){
 const edits=learnedWords(scope).flatMap(([from,to])=>text.includes(from)&&!text.includes(to)?[{from,to,at:text.indexOf(from)}]:[]);
 return [...edits,...voiceSuggestions(text,names)].filter((s,i,all)=>all.findIndex(t=>t.to===s.to)===i).slice(0,3);
}
