'use client';
import { UiText as LabelI18n } from "@/components/language";
import {useEffect,useState,useRef} from 'react';
import {sharedFoodApi,type SharedFoodCatalog,type SharedFoodGroup} from '@/lib/shared-food';
import {foodApi} from './food-ui';
import SharedFoodLibrary from './shared-food-library';

type Choice={label:string;change:string;body:object};
const nutrients={蛋白质:'protein_g',碳水:'carbs_g',脂肪:'fat_g',热量:'calories_kcal',能量:'calories_kcal'} as const;
async function choices(question:string){
 const [target,value]=question.replace(/[。！]$/,'').split(/改名为|更名为|改成|改为|改到|调整为|更正为/);
 const next=value?.replace(/[「」“”《》]/g,'').trim();
 if(!next)return [];
 const groups=(await foodApi<SharedFoodGroup[]>(sharedFoodApi)).filter(g=>['owner','member'].includes(g.role));
 const named=groups.filter(g=>target.includes(g.name));
 const list:Choice[]=[];
 const nutrient=(Object.keys(nutrients) as (keyof typeof nutrients)[]).find(k=>target.includes(k));
 const rename=/改名为|更名为|名称|名字/.test(question);
 for(const group of named.length?named:groups){
  const id=group.id;
  const data=await foodApi<SharedFoodCatalog>(sharedFoodApi+'?library='+id);
  for(const item of data.foods){
   if(!item.removable||!target.includes(item.food.name)||target.includes('套餐'))continue;
   const food=structuredClone(item.food);
   let change='';
   if(rename){change=food.name+' → '+next;food.name=next;}
   else if(nutrient&&food.nutrition){
    const match=next.match(/^(?:每(?:百|100)克\s*)?(\d+(?:\.\d+)?)\s*(克|g|千卡|大卡|kcal)?$/i);
    if(!match)continue;
    const key=nutrients[nutrient],energy=key==='calories_kcal';
    if(match[2]&&energy!==/大卡|千卡|kcal/i.test(match[2]))continue;
    const per100=/每(?:百|100)克/.test(question);
    if(per100&&food.basis.unit!=='g')continue;
    const amount=Number(match[1])*(per100?food.basis.amount/100:1);
    change='每 '+food.basis.amount+food.basis.unit+' '+nutrient+' '+food.nutrition[key]+' → '+amount+(energy?' 千卡':' 克');
    food.nutrition[key]=amount;
   }
   if(change)list.push({label:group.name+' · '+item.food.name,change,body:{action:'edit-food',id,itemId:item.id,expected:item.revision,food}});
  }
  for(const item of data.presets){
   if(!item.removable||!target.includes(item.name))continue;
   const entries=structuredClone(item.entries);
   const matches=entries.filter(e=>target.includes(e.food.name));
   if(!rename&&matches.length!==1)continue;
   let change=item.name+' → '+next;
   if(!rename){
    const entry=matches[0],unit=entry.food.basis.unit;
    const match=next.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
    if(!match||match[2]&&match[2].replace(/^克$/,'g').replace(/^毫升$/,'ml')!==unit)continue;
    change=entry.food.name+' '+entry.quantity+' → '+match[1]+' '+unit;
    entry.quantity=Number(match[1]);
   }
   list.push({label:group.name+' · '+item.name,change,body:{action:'edit-preset',id,itemId:item.id,expected:item.revision,preset:{name:rename?next:item.name,entries}}});
  }
 }
 return list;
}
export default function SharedDraft({question}:{question:string}){
 const [rows,setRows]=useState<Choice[]>([]),[index,select]=useState(-1);
 const [message,setMessage]=useState('正在查找共享条目…'),[done,finish]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
  let live=true;
  choices(question).then(items=>{
   if(!live)return;
   setRows(items);select(items.length===1?0:-1);setMessage(items.length?'':'请在共享库中核对条目和单位。');
  }).catch(e=>{if(live)setMessage(e.message);});
  return ()=>{live=false;};
 },[question]);
 async function save(){
  if(lock.current||done)return;
  lock.current=true;setMessage('保存中…');
  try{await foodApi(sharedFoodApi,rows[index].body);finish(true);setMessage('已保存到共享库。');}
  catch(e){setMessage((e as Error).message);lock.current=false;}
 }
 return <section>
 {rows.length>1&&<label><LabelI18n text={"选择共享条目"}/><select disabled={done||lock.current} value={index} onChange={e=>select(Number(e.target.value))}><option value={-1}><LabelI18n text={"请选择"}/></option>{rows.map((r,i)=><option key={i} value={i}>{r.label} · {r.change}（{i+1}）</option>)}</select></label>}
 {rows[index]&&<><p>{rows[index].label}</p><p>{rows[index].change}</p>{!done&&<button className="primary" type="button" disabled={lock.current} onClick={save}><LabelI18n text={"确认修改共享条目"}/></button>}</>}
 <p role="status">{message}</p>
 {!rows.length&&message!=='正在查找共享条目…'&&<SharedFoodLibrary createRequest={0}/>}
 </section>;
}
