import { amountOf } from './assistant-food-quantity';
import { standardFoodFactor } from './food-units';

const number = '(?:\\d+(?:\\.\\d+)?|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九半])';
const unit = '(?:公斤|千克|公克|毫克|毫升|克|升|kg|mg|ml|g|l|个|枚|份|杯|勺)';
const quantity = '('+number+'\\s*'+unit+')';
const separator = '[，,、。；;\\s]*';
const reversed = new RegExp('^(?:我说的)?不是'+quantity+separator+'(?:而是|应该是|是)'+quantity+'$','i');
const affirmed = new RegExp('^(?:我说的是|应该是|是)?'+quantity+separator+'不是'+quantity+'$','i');
const change = new RegExp('^(?:(?:不对|说错了|改一下|更正一下)'+separator+'(?:应该是|改成|是)?|我说的是|应该是|改成|改为)'+quantity+'$','i');
const named = new RegExp('^(?:把)?([^，,、。；;？?\\n]{1,60}?)(?:的份量|的用量)?(?:改为|改成)'+quantity+'$','i');
const deniedOnly = new RegExp('^不是'+quantity+'$','i');
const amounts = new RegExp(quantity,'gi');
const fields = new RegExp('^('+number+')\\s*('+unit+')$','i');
const punctuation = /[。！!]+$/;
type Clarification = {kind:'quantityClarify'; options?:string[]; question?:string; amount?:string};
const clarification:Clarification = {kind:'quantityClarify'};

function measure(text:string) {
 const [,value,unit]=fields.exec(text)!;
 return {value:amountOf(value),unit};
}

function matchesAmount(actual:string, expected:string) {
 const a=measure(actual), b=measure(expected);
 const factor=standardFoodFactor(a.unit,b.unit);
 return factor!==undefined && Math.abs(a.value*factor-b.value)<1e-8;
}

export function mealQuantityReply(question:string,notes:string,selection?:string) {
 const text=question.normalize('NFKC').trim().replace(punctuation,'').trim();
 const negative=reversed.exec(text), positive=affirmed.exec(text), specific=named.exec(text);
 const amount=negative?.[2]??positive?.[1]??specific?.[2]??change.exec(text)?.[1];
 if(!amount)return null;
 const next=measure(amount);
 if(next.value<=0||next.value>100000)return clarification;
 const old=negative?.[1]??positive?.[2], food=specific?.[1].trim();
 const choices=[];
 const rows=[];
 for(const field of notes.matchAll(/[^，,、;；\r\n]+/g)){
  let start=0;
  for(const joint of field[0].matchAll(/以及|加上|还有|外加|和/g)){
   const left=field[0].slice(start,joint.index),end=joint.index!+joint[0].length;
   if(left.search(amounts)>=0 && field[0].slice(end).search(amounts)>=0){
    rows.push({text:left,offset:field.index!+start});
    start=end;
   }
  }
  rows.push({text:field[0].slice(start),offset:field.index!+start});
 }

 for(const row of rows){
  const parts=[...row.text.matchAll(amounts)];
  if(parts.length!==1){
   if(!food && parts.some(part=>!old || matchesAmount(part[0],old)))return clarification;
   continue;
  }
  const part=parts[0];
  if(part.index!>0 && /[\d.百千万零点十两一二三四五六七八九]/.test(row.text[part.index!-1]))return clarification;
  const label=row.text.replace(part[0],'').trim().replace(punctuation,'').trim();
  if(!label || (food && !label.includes(food)))continue;
  if(old && !matchesAmount(part[0],old))continue;
  choices.push({start:row.offset+part.index!,length:part[0].length,label,original:part[0]});
 }
 const exact=choices.filter(item=>item.label===food);
 const candidates=exact.length?exact:choices;
 if(!candidates.length)return clarification;
 let pick=candidates.length===1 && (!food||exact.length) && (rows.length===1||food||old)?candidates[0]:undefined;
 if(!pick || selection!==undefined){
  if(candidates.length>10)return clarification;
  const prompt:Clarification={kind:'quantityClarify',question:text,amount:next.value+next.unit,options:candidates.map(item=>item.label+'（'+item.original+'）')};
  if(!selection)return prompt;
  const name=selection.normalize('NFKC').trim().replace(punctuation,'').trim().replace(/^(?:我选|就选|选)/,'');
  const ordinal=/^第?([1-9]|10|[一二三四五六七八九十])(?:个|项|种)?$/.exec(name);
  if(/^(?:是|对|是的|就这个|就是这个)$/.test(name))pick=candidates.length===1?candidates[0]:undefined;
  else if(ordinal)pick=candidates[amountOf(ordinal[1])-1];
  else {
   const matching=candidates.filter(item=>item.label===name);
   pick=matching.length===1?matching[0]:undefined;
   if(!matching.length)return null;
  }
  if(!pick)return prompt;
 }
 const {start,length}=pick;
 const updated=notes.slice(0,start)+next.value+next.unit+notes.slice(start+length);
 return updated.length<=1500?{kind:'quantity' as const,notes:updated}:clarification;
}

export function spokenMealCorrection(notes:string) {
 const index=notes.search(/[，,。；;]\s*(?=(?:我说的是|我说的不是|说错了|不对|更正一下|应该是|改成|改为|不是))/);
 if(index<1)return null;
 const original=notes.slice(0,index).trim();
 const followup=notes.slice(index+1).trim().replace(punctuation,'').trim();
 const correction=mealQuantityReply(followup,original);
 if(correction)return {notes:correction.kind==='quantity'?correction.notes:original,clarify:correction.kind==='quantityClarify',pending:correction.kind==='quantityClarify'?correction:undefined};
 const denied=deniedOnly.exec(followup);
 if(!denied)return null;
 const found=[...original.matchAll(amounts)];
 return {notes:original,clarify:found.length!==1 || matchesAmount(found[0][0],denied[1])};
}
