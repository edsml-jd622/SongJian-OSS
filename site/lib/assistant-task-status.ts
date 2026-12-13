export function taskStatusRequest(question:string) {
 const text=question.normalize('NFKC').trim().replace(/^[请帮我麻烦]+/,'').replace(/[。！!]+$/,'');
 if(/全部|所有|批量|每个|不要|别把|如果|然后|顺便|同时|怎么|如何|是否|[?？]|吗$/.test(text))return null;
 const prefix=/^(完成|勾选|重新打开)\s*(.+)$/.exec(text);
 const suffix=/^(?:把|将)?(.+?)(?:标记为|标为|设为|改为|改成)(已完成|未完成|完成)$/.exec(text);
 const raw=prefix?.[2]??suffix?.[1];
 if(!raw)return null;
 const subject=raw.trim().replace(/^待办(?:事项)?\s*/,'');
 const dated=/^(今天|明天|后天|昨天|未设日期|没设日期|\d{4}-\d{2}-\d{2}|(?:本周|这周|下周|周|星期)[一二三四五六日天])(?:的\s*|\s+|(?=待办|[「“"]|$))/.exec(subject);
 if(!text.includes('待办') && !(dated && suffix && /^(?:把|将)/.test(text)))return null;
 const date=dated?.[1];
 const title=subject.slice(dated?.[0].length??0).trim().replace(/^待办(?:事项)?\s*/,'').replace(/(?:这条|这个|这项|的)?待办(?:事项)?$/,'').trim()
  .replace(/^[「“"]|[」”"]$/g,'').trim();
 return (title||date) && title.length<=120 ? {title,date,done:prefix?prefix[1]!=='重新打开':suffix![2]!=='未完成'}:null;
}
export const taskListLead='待办查询结果';
export function taskListRequest(question:string) {
 const text=question.normalize('NFKC').trim().replace(/^(?:请|帮我|请帮我)*\s*/,'').replace(/[。?？!！]+$/,'');
 const match=/^(?:查看|查询|列出|看看)?(?:我)?(今天|明天|后天|昨天|未设日期|没设日期|\d{4}-\d{2}-\d{2}|(?:本周|这周|下周|周|星期)[一二三四五六日天])(?:的)?(?:还)?(?:有哪些|有什么|有啥)?(已完成|未完成)?(?:的)?待办(?:事项)?(?:有哪些|有什么)?$/.exec(text);
 return match?{date:match[1],completed:match[2]==='已完成'}:null;
}
export function listedTaskAction(question:string){
 const text=question.normalize('NFKC').trim().replace(/[。！!]+$/,'');
 if(/全部|所有|批量|不要|别|然后|顺便|同时|[?？]|吗$/.test(text))return null;
 const result=/^(?:请)?(?:把|将)(.+?)(?:标记为|标为|改为|设为)(已完成|未完成|完成)$/.exec(text);
 const prefix=/^(完成|勾选|重新打开)(.+)$/.exec(text);
 return result?{selection:result[1],done:result[2]!=='未完成'}:prefix?{selection:prefix[2],done:prefix[1]!=='重新打开'}:null;
}
export function taskListFollowup(question:string,answer:string) {
 if(!answer.startsWith(taskListLead))return false;
 if(/^(?:下一页|再看一页)[。！!]*$/.test(question.trim()))return true;
 const action=listedTaskAction(question);
 if(!action)return false;
 const q=taskChoiceText(action.selection);
 if(/^(?:前者|后者|第?[1-5一二三四五](?:个|项|条)?)$/.test(q))return true;
 const term=taskReference(q).term;
 return !!term && [...answer.matchAll(/「([^」]+)」/g)].some(match=>match[1].includes(term));
}
export const taskChoiceLead='请选择要更新的待办';
export function taskChoiceText(question:string){
 return question.normalize('NFKC').trim().replace(/[。！!]+$/,'').replace(/^(?:我选|就选|选)\s*/,'').replace(/^[「“"]|[」”"]$/g,'').trim();
}
// Recognize the same short references in the composer and on the server.
export function taskReference(text:string) {
 const value=text.replace(/(?:的)?(?:那|这)(?:个|条|项)(?:待办)?$/,'').replace(/的$/,'').trim();
 const match=/^(今天|明天|后天|昨天|未设日期|没设日期|\d{4}-\d{2}-\d{2}|(?:本周|这周|下周|周|星期)[一二三四五六日天])(?:的)?/.exec(value);
 return {date:match?.[1],term:value.slice(match?.[0].length??0).trim(),pointing:/(?:那|这)(?:个|条|项)(?:待办)?$/.test(text)};
}
export function taskChoiceReply(question:string,answer:string){
 const text=taskChoiceText(question);
 if(!answer.startsWith(taskChoiceLead) || !text || /[?？]/.test(text))return false;
 const ref=taskReference(text);
 return /^(?:取消|算了|前者|后者|第?[1-5一二三四五](?:个|项|条)?)$/.test(text)
  || (!!ref.date && !ref.term) || ref.pointing || [...answer.matchAll(/「([^」]+)」/g)].some(match=>match[1].includes(text) || (!!ref.term && match[1].includes(ref.term)));
}
