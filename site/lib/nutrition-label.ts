import type { NutritionText } from './food-editing.ts';

export function parseNutritionLabel(raw:string) {
 const text=raw.normalize('NFKC').replace(/(\d),(\d)/g,'$1.$2').replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g,'$1');
 const lines=text.split(/[\r\n]+/).map(line=>line.trim()).filter(Boolean);
 const nutrition: NutritionText={calories_kcal:'',protein_g:'',carbs_g:'',fat_g:''};
 const warnings:string[]=[];
 const basisMatches=[...text.matchAll(/(?:per|每)\s*(\d+(?:\.\d+)?)\s*(g|ml|克|毫升)(?![a-z])/gi)];
 const bases=new Set(basisMatches.map(match=>`${Number(match[1])}|${/^(g|克)$/i.test(match[2])?'g':'ml'}`));
 const basis=bases.size===1?[...bases][0].split('|'):null;
 function grams(key: 'protein_g'|'carbs_g'|'fat_g',label:RegExp){
  const rows=lines.filter(line=>label.test(line));
  if(rows.length!==1)return;
  const suffix=rows[0].replace(label,'|').split('|')[1];
  // Do not turn "<0.5" into zero, or choose between serving/100g columns.
  if(/[<>≤≥]/.test(suffix)){warnings.push('含“小于”等范围值，请按包装核对。');return;}
  const values=[...suffix.replace(/\d+(?:\.\d+)?\s*%/g,'').matchAll(/(\d+(?:\.\d+)?)\s*(g|克)(?![a-z])/gi)];
  if(values.length===1&&Number(values[0][1])<=100000)nutrition[key]=String(Number(values[0][1]));
  else if(values.length>1)warnings.push('检测到多列营养，请填写同一列的数值。');
 }
 grams('protein_g',/protein|蛋白\s*质/i);
 grams('carbs_g',/carbohydrate(?:s)?|carbs|碳水化合物|碳水/i);
 grams('fat_g',/^(?:total\s+)?fat\b|^脂\s*肪/i);
 const energy=lines.filter(line=>/energy|calories|热量|能量|\bkcal\b/i.test(line)).join(' ');
 const kcal=[...energy.matchAll(/(\d+(?:\.\d+)?)\s*(?:kcal\b|千卡)/gi)],kj=[...energy.matchAll(/(\d+(?:\.\d+)?)\s*(?:kj\b|千焦)/gi)];
 if(!/[<>≤≥]/.test(energy)){
  if(kcal.length===1)nutrition.calories_kcal=kcal[0][1];
  else if(kcal.length===0&&kj.length===1){nutrition.calories_kcal=String(Math.round(Number(kj[0][1])/4.184*100)/100);warnings.push('已将 kJ 换算为 kcal，请核对。');}
  else if(kcal.length>1||kj.length>1)warnings.push('检测到多列热量，请选择同一计量基准。');
  else {const calories=energy.match(/^\s*Calories\s*:?\s*(\d+(?:\.\d+)?)\s*$/i);if(calories)nutrition.calories_kcal=calories[1];}
 }
 if(!basis)warnings.push('未确定营养对应的数量，请对照标签填写。');
 if(Object.values(nutrition).some(value=>!value))warnings.push('未可靠识别的营养已留空，请补齐；不会按 0 保存。');
 return {nutrition,amount:basis?.[0]??'',unit:basis?.[1]??'g',warnings:[...new Set(warnings)]};
}
