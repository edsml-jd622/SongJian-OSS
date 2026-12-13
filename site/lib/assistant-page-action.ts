import { financeMonth } from './finance';
import type { AssistantSource } from './private-assistant';

export function moduleMonth(question:string,today:string) {
 const iso = question.match(/[1-9]\d{3}-\d{2}(?!\d)/);
 if (iso) return financeMonth.safeParse(iso[0]).data??null;
 const named = question.match(/(?:([1-9]\d{3})年)?(\d{1,2})月/);
 if (named) return financeMonth.safeParse((named[1]??today.slice(0,4))+'-'+named[2].padStart(2,'0')).data??null;
 if (/上个?月|下个?月/.test(question)) {
  const date=new Date(today.slice(0,7)+'-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+(/上个?月/.test(question)?-1:1));
  return date.toISOString().slice(0,7);
 }
 return today.slice(0,7);
}

export function assistantPageAction(question:string,today:string,owner:boolean):{answer:string;sources:AssistantSource[]}|null {
 if (/不要|不用|取消导入|如果|假如/.test(question)) return null;
 const link = (answer:string,name:string,href:string)=>({answer,sources:[{name,href,detail:''}]});
 const entry = (answer:string,name:string,section:string,action:string,extra:Record<string,string>={})=>
  link(answer,name,'/space?'+new URLSearchParams({section,assistantAction:action,...extra}));
 if (/导出|下载.{0,15}(?:账单|流水|物品账本|订阅清单)/.test(question)) {
  const month = moduleMonth(question,today);
  if (/物品账本|物品.*CSV/i.test(question)) return link('点击下载物品账本 CSV。','下载物品账本','/api/private-assistant/export?kind=possessions');
  if (/订阅/.test(question)) return link('点击下载订阅清单 JSON。','下载订阅清单','/api/private-assistant/export?kind=subscriptions');
  if (/记账|流水|账单/.test(question)) return month
   ? link('点击下载 '+month+' 的记账流水 JSON。','下载 '+month+' 流水','/api/private-assistant/export?kind=finance&month='+month)
   : {answer:'请提供有效月份，例如 2026-12。',sources:[]};
  if (/空间|备份|全部数据/.test(question)) return entry('打开空间菜单，使用「导出数据」。','打开空间菜单','overview','space-settings');
 }
 if (/导入/.test(question)) {
  if (/Apple.{0,6}日记|日记/i.test(question)) return entry('选择 Apple 日记导出的 ZIP，核对预览后再导入。','打开 Apple 日记导入','journal','journal-import');
  if (/微信|支付宝|Apple Card|银行|记账|账单/i.test(question)) return entry('选择账单文件，核对要入账的流水。','打开账单导入','finance','finance-import');
  if (/物品|CSV/i.test(question)) return entry('选择物品 CSV，核对预览后导入。','打开物品导入','possessions','possessions-import');
  if (/旅行|行程|HTML/i.test(question)) return entry('选择行程 HTML、核对年份，再预览安排。','打开行程导入','travel','travel-import',{travelTab:'plan'});
 }
 if (/NeoDB/i.test(question) && /搜|查找|收藏/.test(question)) {
  const kind = /电影|影视|剧集/.test(question)?'movie':/音乐|专辑/.test(question)?'music':/游戏/.test(question)?'game':'book';
  return entry('从 NeoDB 中选择准确的作品，然后确认收藏。','打开 NeoDB 搜索','library','catalog-search',{mediaKind:kind});
 }
 if (/共享食物库|共享库/.test(question) && /复制|分享|更新|搜|查|邀请|成员|加入|管理/.test(question)) {
  return entry('选择共享库和条目，在共享库中继续操作。','打开共享食物库','meal','shared-food',{mealTab:'foods',foodTab:'shared'});
 }
 if (/管理.{0,8}分享|分享管理|已有.{0,8}分享|分享链接列表/.test(question)) {
  return entry('可以查看已生成的链接、到期时间和撤销状态。','打开分享管理','overview','share-history');
 }
 if (/上传|更换|添加/.test(question) && /照片|图片|封面|附件|票券|视频/.test(question)) {
  if (/摄影|作品集/.test(question)) return owner
   ? entry('打开作品管理，选定专辑和本机文件。','打开摄影作品管理','photo','photo-files')
   : {answer:'摄影作品由站主管理。',sources:[]};
  if (/票券|旅行|火车|车票|机票|航班|行程/.test(question)) return entry('打开对应旅行，在票券面板选择文件。','打开旅行与票券','travel','travel-files',{travelTab:'plan'});
  if (/日记/.test(question)) return entry('打开要附加图片的日记，在编辑器中选择。','打开日记','journal','journal-files');
  if (/宠物/.test(question)) return entry('打开对应的宠物档案，选择照片或附件。','打开宠物档案','pets','pet-files');
  if (/物品/.test(question)) return entry('打开对应物品，在详情中选择照片或附件。','打开物品账本','possessions','possession-files');
  if (/食物库|套餐/.test(question)) return entry('打开要修改的食物或套餐，选择封面。','打开食物库','meal','food-files',{mealTab:'foods'});
  if (/书影音|游戏|文娱|收藏|电影|图书|音乐/.test(question)) return entry('打开对应收藏并编辑，在封面栏选择图片。','打开文娱收藏','library','media-files');
  if (/餐食|饮食|早餐|午餐|晚餐|加餐/.test(question)) return entry('打开对应餐食，在编辑器中选择照片。','打开饮食记录','meal','meal-files');
 }
 if (/Apple Health|健康同步|连接设备|设备同步|导入训练/i.test(question)) {
  return entry('打开健身设置，按设备上的授权提示连接或同步。','打开健身','fitness','gym-sync');
 }
 if (/摄影.{0,10}存储|作品存储|照片存储设置/.test(question)) {
  return owner?link('可以在存储设置中管理摄影原件与归档。','打开摄影存储设置','/space/storage'):
   {answer:'摄影存储由站主管理。',sources:[]};
 }
 if (/空间.{0,10}(?:主题|导航|账号)|切换主题|空间设置/.test(question) && /打开|更换|修改|调整|设置|管理/.test(question)) {
  return entry('在空间设置中选择主题、导航或账号选项。','打开空间设置','overview','space-settings');
 }
 return null;
}

export function takeAssistantPageAction(action:string) {
 const url=new URL(window.location.href);
 if (url.searchParams.get('assistantAction')!==action) return null;
 url.searchParams.delete('assistantAction');
 history.replaceState(history.state,'',url);
 return url.searchParams;
}
