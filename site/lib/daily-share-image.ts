import {shareSetLabel,type DailySnapshot} from './daily-share';
import {translate,type Language} from './language';
export async function dailyShareImages(snapshot:DailySnapshot,language:Language='zh-CN'):Promise<File[]>{
 await document.fonts.ready;
 const t=(s:string)=>translate(s,language),canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1600;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('当前浏览器无法生成图片。');
 type Line={text:string;size:number;color:string;gap:number};const lines:Line[]=[];
 const line=(text:string,size=28,color='#35574c',gap=12)=>lines.push({text,size,color,gap});
 const n=(value:number)=>new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value);
 line(snapshot.meals.length&&snapshot.workouts.length?t('饮食与训练'):snapshot.meals.length?t('饮食记录'):t('训练记录'),52,'#183c32',24);
 if(snapshot.nutrition){line(`${t('已记录摄入')}  ${n(snapshot.nutrition.calories_kcal)} kcal`,36);line(`${t('蛋白质')} ${n(snapshot.nutrition.protein_g)} g · ${t('碳水')} ${n(snapshot.nutrition.carbs_g)} g · ${t('脂肪')} ${n(snapshot.nutrition.fat_g)} g`);}
 if(snapshot.workouts.length)line(`${t('训练时长')}  ${snapshot.workoutMinutes===null?'—':n(snapshot.workoutMinutes)} ${t('分钟')}`,36);
 if(snapshot.measuredMeals<snapshot.meals.length)line(t('营养未记录的餐食未计入合计'),24,'#6d8277');
 for(const meal of snapshot.meals){line(meal.title+(meal.nutrition?' · '+n(meal.nutrition.calories_kcal)+' kcal':''),34,'#183c32',18);for(const food of meal.foods)line(`${food.name}  ·  ${n(food.quantity)} ${food.unit}`);}
 for(const workout of snapshot.workouts){line(workout.title+(workout.minutes===null?'':` · ${n(workout.minutes)} ${t('分钟')}`),34,'#183c32',18);if(workout.energyKcal!==null)line(`${t('记录消耗')} ${n(workout.energyKcal)} kcal`);for(const exercise of workout.exercises){line(exercise.name,30);for(const [i,set]of exercise.sets.entries())line(`${i+1}. ${shareSetLabel(set,exercise.measure,exercise.loadLabel,language==='en')}`,26,'#526f62',7);}}
 const pages:Line[][]=[[]];let height=200;
 for(const item of lines){ctx.font=`${item.size>=34?'600 ':'400 '}${item.size}px sans-serif`;let text='';const wrapped:string[]=[];for(const char of Array.from(item.text)){if(text&&ctx.measureText(text+char).width>900){wrapped.push(text);text='';}text+=char;}if(text)wrapped.push(text);for(const part of wrapped){const needed=item.size*1.5+item.gap;if(height+needed>1450){pages.push([]);height=200;}pages.at(-1)!.push({...item,text:part});height+=needed;}}
 const result:File[]=[];
 for(const[index,page]of pages.entries()){
  const background=ctx.createLinearGradient(0,0,1080,1600);background.addColorStop(0,'#f2f5ed');background.addColorStop(1,'#dcebe2');ctx.fillStyle=background;ctx.fillRect(0,0,1080,1600);
  ctx.textBaseline='top';ctx.fillStyle='#638375';ctx.font='24px sans-serif';ctx.fillText('SONGJIAN · DAILY',90,64);ctx.fillText(snapshot.date,90,110);
  let y=200;for(const item of page){ctx.font=`${item.size>=34?'600 ':'400 '}${item.size}px sans-serif`;ctx.fillStyle=item.color;ctx.fillText(item.text,90,y);y+=item.size*1.5+item.gap;}
  ctx.fillStyle='#638375';ctx.font='24px sans-serif';ctx.fillText(`${t('松间')} · ${t('当日记录 · 分享快照')}`,90,1515);ctx.textAlign='right';ctx.fillText(`${index+1} / ${pages.length}`,990,1515);ctx.textAlign='left';
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('图片生成失败，请重试。')),'image/png'));
  result.push(new File([blob],`songjian-${snapshot.date}-${index+1}.png`,{type:'image/png'}));
 }
 return result;
}
