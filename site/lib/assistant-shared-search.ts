import { env } from './space-env';
import { currentSpace } from './space-context.mjs';

export async function assistantSharedSearch(question:string) {
 if (!/共享食物库|共享库/.test(question) || !/查|搜|找|有哪些|列出/.test(question)
   || /邀请|成员|修改|加入|新增|更新|复制|关联|然后|接着/.test(question)) return null;
 const account=currentSpace()?.email;
 const db=env.SHARED_FOOD_DB;
 if (!db||!account) return {answer:'共享食物库暂不可用。',sources:[]};
 const quoted=question.match(/[《「“](.{1,100}?)[》」”]/u)?.[1];
 const after=question.match(/(?:共享食物库|共享库)(?:里的?|中(?:的)?|的)\s*([^。？?！!]{1,80})/u)?.[1]?.trim();
 const value=quoted??after??'';
 const term=/^(?:食物|套餐|内容|条目|有哪些)$/.test(value)?'':value;
 const access="(l.owner_email=?1 OR EXISTS (SELECT 1 FROM shared_food_members m WHERE m.library_id=l.id AND m.email=?1 AND m.status='approved'))";
 const {results}=await db.prepare(`SELECT l.name AS library,i.kind,json_extract(i.value,'$.name') AS name
  FROM shared_food_items i JOIN shared_food_libraries l ON l.id=i.library_id
  WHERE ${access} AND (?2='' OR instr(lower(json_extract(i.value,'$.name')),lower(?2))>0)
  ORDER BY i.updated_at DESC,i.id LIMIT 13`).bind(account,term).all<{library:string;kind:'food'|'preset';name:string}>();
 const answer=results.length?(results.length>12?'找到以下 12 项：':'找到以下条目：')+
  '\n'+results.slice(0,12).map(item=>item.name+' · '+(item.kind==='food'?'食物':'套餐')+' · '+item.library).join('\n')
  : '当前可访问的共享库里没有找到'+(term?'「'+term+'」':'条目')+'。';
 return {answer,sources:[{name:'打开共享食物库',href:'/space?section=meal&mealTab=foods&foodTab=shared',detail:''}]};
}
