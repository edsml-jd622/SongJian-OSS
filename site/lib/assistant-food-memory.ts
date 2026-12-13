const list=/^(?:请|帮我)?(?:查看|列出|看看|显示)(?:你记住的|我的|所有)?食物(?:叫法|别名)[。！!]?$/;
const forget=/^(?:请|帮我)?(?:忘记|忘掉|移除|删除)食物(?:叫法|别名)\s*[「“"]?([^「」“”"\n]{1,100}?)[」”"]?[。！!]?$/;
const confirmation=/^确认忘记食物叫法「([^「」\n]{1,100})」$/;
const nameKey=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');

export async function foodMemoryAnswer(db:D1Database,question:string,lastAnswer?:string) {
 if(list.test(question)){
  const rows=await db.prepare("SELECT alias,json_extract(food,'$.name') AS name FROM assistant_food_aliases JOIN favorite_foods ON food_id=id ORDER BY alias LIMIT 51").all<{alias:string;name:string}>();
  return !rows.results.length?'还没有记住食物叫法。':rows.results.slice(0,50).map(row=>'「'+row.alias+'」对应「'+row.name+'」').join('\n')+(rows.results.length>50?'\n仅显示前 50 项。':'');
 }
 const confirmed=confirmation.exec(question);
 const alias=nameKey((confirmed??forget.exec(question))?.[1]??'');
 if(!alias)return null;
 const row=await db.prepare("SELECT food_id,json_extract(food,'$.name') AS name FROM assistant_food_aliases JOIN favorite_foods ON food_id=id WHERE alias=?").bind(alias).first<{food_id:string;name:string}>();
 if(!row)return '当前空间没有保存「'+alias+'」这个叫法。';
 const prompt='要忘记「'+alias+'」对应「'+row.name+'」的叫法吗？回复「确认忘记食物叫法「'+alias+'」」即可。食物和餐食记录会保留。';
 if(!confirmed || lastAnswer!==prompt)return prompt;
 const result=await db.prepare("DELETE FROM assistant_food_aliases WHERE alias=? AND food_id=? AND EXISTS(SELECT 1 FROM favorite_foods WHERE id=? AND json_extract(food,'$.name')=?)")
  .bind(alias,row.food_id,row.food_id,row.name).run();
 return result.meta.changes?'已忘记「'+alias+'」这个叫法。':'叫法已经变更，请重新核对。';
}
