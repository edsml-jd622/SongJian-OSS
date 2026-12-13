// Only split a trailing creation request. Keep the original utterance for the model.
const ending=/(?:(?:请|麻烦)\s*)?(?:(?:帮我|给我|替我|帮忙)\s*)?(?:(?:添加|加入|加|记|记录|写|放|存|补记)(?:到|进|入|在)?(?:我的)?(日程|待办|日记|物品账本|物品库|旅行足迹|足迹|个人食物库|食物库|文娱|书影音|账本|相册|饮食|餐食)(?:里|中)?|记一笔支出|记一笔|记账|加进去|加上|添加|补记|补录|记录|记一下|记下来|记上|记下|登记|收藏|建一下)(?:一下|上|下来)?(?:吧|啊|哦)?[。！!\s]*$/;
export function spokenAction(question:string){
 const q=question.trim();
 if (/不要|不用|不必|别(?:帮|给|加|记|录|写)|没吃|没喝|不需要|别再|还未|尚未|未付款|未支付|不要再|先别|不想|没看|还没|如果|假如|哪些|什么|多少|有没有|是否|如何|怎么|能否|[?？]|删除|撤销|修改|改为|改成|共享|批量|清空|取消|查询|帮我查|查一下|查看/.test(q)) return null;
 const end=ending.exec(q);
 if(!end || /^(?:记录|收藏|记账|登记)[。！!\s]*$/.test(end[0])) return null;
 const body=q.slice(0,end.index).replace(/[\s，,。！!：:]+$/,'');
 if(!body || /(?:的|没|不|找|翻|查|所有|全部|历史)$/.test(body)) return null;
 const destination=end[1];
 const expense=destination==='账本'||!destination&&!/收入|工资|到账|订阅|续费|报销|退款|转账|进账|收款/.test(body)&&
   (/记账|记一笔支出/.test(end[0])||/花了|花费|付了|支付了|支出|消费了/.test(body)&&/\d/.test(body));
 return {body,destination,expense};
}

