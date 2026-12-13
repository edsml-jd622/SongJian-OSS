import type { MealImageSnapshot, MealShareNutrition } from './meal-share';
import { translate, type Language } from './language';

export async function mealShareImages(snapshot:MealImageSnapshot,language:Language):Promise<File[]> {
 await document.fonts.ready;
 const t=(text:string)=>translate(text,language),n=(value:number)=>new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value);
 const canvas=document.createElement('canvas');canvas.width=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('当前浏览器无法生成图片。');
 type Row={text:string;size:number;bold:boolean;color:string};type Block={rows:Row[];gap:number;rule?:boolean};
 const blocks:Block[]=[];
 const row=(text:string,size=28,bold=false,color='#35574c'):Row=>({text,size,bold,color});
 const macros=(value:MealShareNutrition)=>`${t('蛋白质')} ${n(value.protein_g)} g  ·  ${t('碳水')} ${n(value.carbs_g)} g  ·  ${t('脂肪')} ${n(value.fat_g)} g`;
 blocks.push({rows:[row(t('当日摄入'),25),row(snapshot.nutrition?n(snapshot.nutrition.calories_kcal)+' kcal':'— kcal',58,true),row(snapshot.nutrition?macros(snapshot.nutrition):t('营养待补全'),29)],gap:34});
 blocks.push({rows:[row(t('仅计营养完整的已完成餐食'),23,false,'#71827d')],gap:22});
 for(const meal of snapshot.meals){
  blocks.push({rows:[row(meal.title,36,true,'#183c32'),row(meal.nutrition?n(meal.nutrition.calories_kcal)+' kcal  ·  '+macros(meal.nutrition):t(meal.status==='已完成'?'营养待补全':meal.status),25)],gap:22,rule:true});
  if(!meal.foods.length)blocks.push({rows:[row(t('尚未添加食物'),26,false,'#71827d')],gap:20});
  for(const food of meal.foods)blocks.push({rows:[row(food.name+'  ·  '+n(food.quantity)+' '+food.unit,29,true),row(food.nutrition?n(food.nutrition.calories_kcal)+' kcal  ·  '+macros(food.nutrition):t('营养待补全'),25,false,'#627a6e')],gap:22});
 }
 // Wrap using actual font metrics, then paginate at block boundaries so food
 // names stay with their nutrition. Each canvas stays within mobile limits.
 function font(r:Row){return `${r.bold?600:400} ${r.size}px sans-serif`;}
 const wrapped=blocks.map(block=>{const rows:Row[]=[];for(const r of block.rows){ctx.font=font(r);let text='';for(const char of Array.from(r.text)){if(text&&ctx.measureText(text+char).width>904){rows.push({...r,text});text='';}text+=char;}if(text)rows.push({...r,text});}return {...block,rows};});
 const height=(block:Block)=>block.rows.reduce((sum,r)=>sum+r.size*1.5,0)+block.gap+(block.rule?22:0);
 const pages:Block[][]=[[]];let used=0;
 for(const block of wrapped){if(used+height(block)>1210&&pages.at(-1)!.length){pages.push([]);used=0;}pages.at(-1)!.push(block);used+=height(block);}
 const result:File[]=[];
 for(const [index,page] of pages.entries()){
  canvas.height=Math.ceil(Math.max(650,230+page.reduce((sum,block)=>sum+height(block),0)+95));
  const background=ctx.createLinearGradient(0,0,1080,canvas.height);background.addColorStop(0,'#f4f7f2');background.addColorStop(1,'#e1ede5');ctx.fillStyle=background;ctx.fillRect(0,0,1080,canvas.height);ctx.textBaseline='top';
  ctx.fillStyle='#6b8879';ctx.font='23px sans-serif';ctx.fillText('SONGJIAN · FOOD DIARY',88,50);ctx.fillText(snapshot.date,88,93);ctx.fillStyle='#183c32';ctx.font='600 44px sans-serif';ctx.fillText(t('饮食记录'),88,142);
  let y=230;for(const block of page){if(block.rule){ctx.strokeStyle='#c5d8cc';ctx.beginPath();ctx.moveTo(88,y);ctx.lineTo(992,y);ctx.stroke();y+=22;}for(const r of block.rows){ctx.font=font(r);ctx.fillStyle=r.color;ctx.fillText(r.text,88,y);y+=r.size*1.5;}y+=block.gap;}
  ctx.fillStyle='#6b8879';ctx.font='23px sans-serif';ctx.fillText(t('松间')+' · '+snapshot.date,88,canvas.height-54);ctx.textAlign='right';ctx.fillText(`${index+1} / ${pages.length}`,992,canvas.height-54);ctx.textAlign='left';
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('图片生成失败，请重试。')),'image/png'));
  result.push(new File([blob],`songjian-meals-${snapshot.date}-${index+1}.png`,{type:'image/png'}));
 }
 return result;
}
