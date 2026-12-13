import { parseCsv } from './csv.ts';
import { decimalMoney,minorUnits,possessionId,possessionInput,validateTimeline,type Possession,type PossessionInput } from './possessions.ts';

const columns=['name','purchase_date','purchase_price','currency','category','notes','id','events','purchase_details','pinned','tracking_since'] as const;
const aliases:Record<string,typeof columns[number]>={
 物品名:'name',名称:'name',购买日期:'purchase_date',实付金额:'purchase_price',购买价格:'purchase_price',币种:'currency',分类:'category',备注:'notes',
};
type Preview={row:number;id:string;item:PossessionInput};
type Issue={row:number;message:string};

const formulaLead=/^[\t\r\n ]*[=+\-@]|^[\t\r\n]/;
const unescapeFormula=(text:string)=>text.startsWith("'")&&(text[1]==="'"||formulaLead.test(text.slice(1)))?text.slice(1):text;
function cell(value:string) {
 const text=value.startsWith("'")||formulaLead.test(value)?"'"+value:value;
 return '"'+text.replaceAll('"','""')+'"';
}

function csvRow(values:string[]){return values.map(cell).join(',');}
export function exportPossessionsCsv(items:Possession[]) {
 return '\uFEFF'+csvRow([...columns])+'\r\n'+items.map(item=>csvRow([
   item.name,item.purchaseDate,decimalMoney(item.price),item.currency,item.category,item.notes,item.id,JSON.stringify(item.events),
  item.care?JSON.stringify({...item.care,proof:undefined}):'',item.pinned===undefined?'':String(item.pinned),item.trackingSince??'',

 ])).join('\r\n')+(items.length?'\r\n':'');
}

async function importId(key:string) {
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('possession-csv:'+key)));
 bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const hex=[...bytes.slice(0,16)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export async function previewPossessionsCsv(text:string) {
 if(text.length>1024*1024)throw Error('CSV 不能超过 1 MB。');
 const rows=parseCsv(text),rawHeader=rows.shift();
 if(!rawHeader)throw Error('CSV 缺少表头。');
 const header=rawHeader.map(value=>{
  const column=value.trim();
  return Object.hasOwn(aliases,column)?aliases[column]:column.toLowerCase();
 });
 const items:Preview[]=[],issues:Issue[]=[];
 const occurrences=new Map<string,number>(),seenIds=new Set<string>();
 if(new Set(header).size!==header.length||['name','purchase_date','purchase_price'].some(key=>!header.includes(key)))
  throw Error('CSV 须包含物品名、购买日期和实付金额，表头不能重复。');
 if(rows.filter(cells=>cells.some(value=>value.trim())).length>500)throw Error('每次最多导入 500 件物品。');
 for(const [index,cells] of rows.entries()){
  if(!cells.some(value=>value.trim()))continue;
  const row=index+2;
  try{
   if(cells.length!==header.length)throw Error('这一行的字段数与表头不同。');
   const fields=Object.fromEntries(header.map((key,col)=>[key,unescapeFormula(cells[col])]));
   const price=minorUnits(fields.purchase_price);
   if(price===null)throw Error('实付金额无效，最多两位小数。');
   let events:unknown=[];
   if(fields.events?.trim()){
    try{events=JSON.parse(fields.events);}catch{throw Error('事件字段须使用导出格式。');}
   }
   let care:unknown;
   if(fields.purchase_details?.trim()){
    try{care=JSON.parse(fields.purchase_details);}catch{throw Error('购买与售后字段须使用导出格式。');}
    if(care&&typeof care==='object'&&'proof' in care)delete care.proof;
   }
   const result=possessionInput.safeParse({
    name:fields.name,purchaseDate:fields.purchase_date.trim(),price,currency:fields.currency?.trim().toUpperCase()||'CNY',
    category:fields.category,notes:fields.notes,events,...(care===undefined?{}:{care}),
    ...(fields.pinned?{pinned:fields.pinned==='true'?true:fields.pinned==='false'?false:fields.pinned}:{}),
    ...(fields.tracking_since?.trim()?{trackingSince:fields.tracking_since.trim()}:{}),
   });
   if(!result.success)throw Error('名称、购买日期、币种或事件格式无效。');
   const item=result.data,problem=validateTimeline(item);
   if(problem)throw Error(problem);
   let id=fields.id?.trim().toLowerCase();
   if(id&&!possessionId.safeParse(id).success)throw Error('物品编号无效。');
   if(!id){
    const identity=JSON.stringify(item),occurrence=(occurrences.get(identity)??0)+1;
    occurrences.set(identity,occurrence);
    id=await importId(identity+':'+occurrence);
   }
   if(seenIds.has(id))throw Error('这份 CSV 中已有相同的物品编号。');
   seenIds.add(id);items.push({id,item,row});
  }catch(e){issues.push({row,message:(e as Error).message});}
 }
 return {items,issues};
}
