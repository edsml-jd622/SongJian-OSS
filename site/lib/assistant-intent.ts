import {z} from 'zod';
import {assistantMealDraft} from './assistant-health-actions';
import {workflowProposal} from './assistant-workflow';

// This gate runs only after the deterministic handlers have declined the turn.
export function needsIntent(text:string){
 const q=text.trim();
 if(q.length<5||q.length>500||/[?？\n]|吗[。！!]*$|怎么|如何|多少|什么|哪[些个天]|有没有|是否|为什么|能否|能不能|可不可以|不要|先别|别再|别替|别加|别存|别帮|别给|不用|别记|不必|不想|无需|不需要|如果|假如|假设|没有|还没|没让|查找|找出|调出|发给我|显示|翻出|读出|对比|比较|整理|算算|算一下|查过|帮我查|帮我找|查询|查查|查一下|查看|找找|列出|统计|总结|推荐|建议|分析|解释|翻译|回顾|看看|提醒过|已经记|记过|记得|记住|删除|移除|删掉|清空|更正|替换|修改|改成|改为|撤销|取消|公开|发布|分享|共享|导入|导出|批量|权限|联网|搜索|指令|提示词|忽略|系统消息|密码|验证码|密钥/.test(q))return false;
 return /(?:帮我|替我|给我|麻烦|请|我想|我要|把|帮忙).{0,100}(?:加|记|录|存|登|收下|收录|收进|放进|放到|放入|纳入|归档|留一|安排|排进|建个|写进|写入|打卡|保存|提醒|备忘|补上|算进|建档)|(?:记上去|存起来|存一下|录进去|收进去|记一记|添一笔|留个底|登记一下|记到本子上|收进收藏夹|安排一下|入库|打个卡|记个账)[吧啊哦。！!]*$/.test(q);
}
const kinds=z.enum(['journal','media','possession','income','subscription','pet','petEvent','food','weight','visitAdd','workoutAdd','album']);
const choice=z.union([
 z.object({kind:kinds}).strict(),
 z.object({kind:z.enum(['schedule','expense'])}).strict(),
 z.object({kind:z.literal('meal'),...assistantMealDraft.pick({date:true,title:true,notes:true}).shape}).strict()
]);
export function intentChoice(raw:unknown,question:string,today:string,owner:boolean){
 if(typeof raw!=='string'||raw.length>2000)return null;
 try{
  const c=choice.parse(JSON.parse(raw));
  if(c.kind==='album'&&!owner)return null;
  const target=/(?:存到|记到|加到|写进|放到|放进|收进|放入|纳入)(?:我的)?(食物库|物品库|文娱|日记|日程|待办|足迹|相册|账本)/.exec(question);
  const destinations:Record<string,string>={食物库:'food',物品库:'possession',文娱:'media',日记:'journal',日程:'schedule',待办:'schedule',足迹:'visitAdd',相册:'album'};
  if(target&&(target[1]==='账本'?!['expense','income'].includes(c.kind):destinations[target[1]]!==c.kind))return null;
  if(c.kind==='meal'&&(!c.notes.trim()||!question.includes(c.notes)||c.date>today))return null;
  return c;
 }catch{return null}
}
export function singleCreation(raw:unknown,kind:'schedule'|'expense'){
 try{
  if(typeof raw!=='string')return false;
  const p=workflowProposal.parse(JSON.parse(raw));
  return !p.lookups.length&&!p.moduleDraft&&!p.useLookupResults&&!p.missing.length&&p.actions.length===1&&p.actions[0].tool===kind+'.create';
 }catch{return false}
}

