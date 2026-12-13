import {assistantDomains,assistantTerms} from './private-assistant';

const list=/^(?:请|帮我)?(?:查看|列出|看看|显示)(?:你记住的|我的|所有)?(?:长期记忆|偏好)(?:\s*第(\d{1,2})页)?[？?。！!]?$/;
const remember=/^(?:请|帮我)?(?:记住|记一下我的偏好)[：:,，\s]+([\s\S]{1,400})$/;
const edit=/^(?:把|将)?(?:记忆|偏好)「([^「」]{1,400})」(?:改为|改成)「([^「」]{1,400})」[。！!]?$/;
const forget=/^(确认)?(?:忘记|忘掉)(?:记忆|偏好)「([^「」]{1,400})」[。！!]?$/;

export async function manageAssistantPreferences(db:D1Database,question:string,previous?:string) {
 const paging=list.exec(question);
 if(paging){
  const rows=await db.prepare('SELECT text FROM assistant_preferences ORDER BY updated_at DESC,text').all<{text:string}>();
  if(!rows.results.length)return '还没有保存长期偏好。可以说「记住：……」。';
  const pages=Math.ceil(rows.results.length/5),page=Math.min(pages,Math.max(1,Number(paging[1]??1)));
  return rows.results.slice((page-1)*5,page*5).map(row=>'「'+row.text+'」').join('\n')+
   (page<pages?'\n继续查看请说「查看长期记忆第'+(page+1)+'页」。':'');
 }
 const global=/^(?:请)?(?:跨模块记住|所有模块记住|全局记住)[：:,，\s]+(.{1,350})$/.exec(question);
 const add=global?'全局 · '+global[1].trim():remember.exec(question)?.[1].trim();
 if(add){
  const result=await db.prepare('INSERT INTO assistant_preferences(text,updated_at) SELECT ?,? WHERE EXISTS(SELECT 1 FROM assistant_preferences WHERE text=?) OR (SELECT count(*) FROM assistant_preferences)<50 ON CONFLICT(text) DO UPDATE SET updated_at=excluded.updated_at').bind(add,Date.now(),add).run();
  return result.meta.changes?'已记住「'+add+'」。':'已经保存了 50 条偏好。可先查看并整理长期记忆。';
 }
 const change=edit.exec(question);
 if(change){
  const before=change[1].trim(),after=change[2].trim();
  if(!after)return '请写出要保存的新偏好。';
  const result=await db.prepare('UPDATE OR IGNORE assistant_preferences SET text=?,updated_at=? WHERE text=?').bind(after,Date.now(),before).run();
  return result.meta.changes?'已把这条偏好更新为「'+after+'」。':'请核对原文，或查看新偏好是否已存在。';
 }
 const drop=forget.exec(question);
 if(!drop)return null;
 const value=drop[2].trim();
 if(!await db.prepare('SELECT 1 AS found FROM assistant_preferences WHERE text=?').bind(value).first())return '当前空间没有这条偏好。';
 const prompt='要忘记「'+value+'」吗？请回复：确认忘记偏好「'+value+'」';
 if(!drop[1]||previous!==prompt)return prompt;
 await db.prepare('DELETE FROM assistant_preferences WHERE text=?').bind(value).run();
 return '已忘记这条偏好。';
}

export async function relevantPreferences(db:D1Database,question:string) {
 const rows=await db.prepare('SELECT text FROM assistant_preferences ORDER BY updated_at DESC,text LIMIT 50').all<{text:string}>();
 const terms=assistantTerms(question);
 const topics=(text:string)=>[...assistantDomains(text),...['订阅','日程','旅行','记账','宠物'].filter(topic=>text.includes(topic))];
 const domains=topics(question);
 return rows.results.map(({text})=>{
  const saved=text.toLowerCase();
  const score=(text.startsWith('全局 · ')?1:0)+terms.filter(term=>saved.includes(term.toLowerCase())).length*2+topics(text).filter(domain=>domains.includes(domain)).length;
  return {text,score};
 }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,5).map(item=>item.text);
}
