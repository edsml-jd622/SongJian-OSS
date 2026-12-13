'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useState,type ReactNode } from 'react';
import { ArrowLeft,Box,CalendarClock,ChevronDown,History,MoreHorizontal,Paperclip,type LucideIcon } from 'lucide-react';
import { confirmInterface } from '@/lib/language';
import { displayMoney,eventText,possessionCosts,possessionEventChoices,statusText,summarizePossession,type Possession,type PossessionAction,type PossessionSummary } from '@/lib/possessions';
import { daysBetween,possessionDeadlines } from '@/lib/possessions-insights';
import { AttachmentList } from './possessions-attachments';
import { coverUrl } from './possessions-dialogs';

const number=new Intl.NumberFormat('zh-CN');
const actionText={expense:'记录费用',retire:'退役',sale:'卖出'};

export function ItemCover({item,banner=false}:{item:Pick<PossessionSummary,'id'|'cover'>;banner?:boolean}){
 const [failed,setFailed]=useState<string|null>(null);
 const photo=item.cover!==failed?item.cover:null;
 return <span className={'possession-cover'+(banner&&photo?' possession-cover-banner':'')} data-photo={!!photo} aria-hidden="true">
  {photo
   ? <img alt="" src={coverUrl(item.id,photo)} loading={banner?'eager':'lazy'} onError={()=>setFailed(photo)}/>
   : <Box size={22} strokeWidth={1.5}/>}
 </span>;
}

function DetailGroup({title,summary,icon:Icon,attention,children}:{title:string;summary:string;icon:LucideIcon;attention?:boolean;children:ReactNode}){
 return <details className="possession-detail-group">
  <summary>
   <span className="possession-detail-icon"><Icon size={19} aria-hidden="true"/></span>
   <span className="possession-detail-label"><strong>{title}</strong><small data-attention={attention||undefined}>{summary}</small></span>
   <ChevronDown size={18} className="possession-detail-chevron" aria-hidden="true"/>
  </summary>
  <div className="possession-detail-content">{children}</div>
 </details>;
}

export function PossessionDetail({item,today,disabled,onBack,onEdit,onManage,onEvent,onRemoveEvent,onDelete}:{
 item:Possession;today:string;disabled:boolean;
 onBack:()=>void;onEdit:()=>void;onManage:()=>void;onEvent:(action:PossessionAction)=>void;onRemoveEvent:(id:string)=>void;onDelete:()=>void;
}){
 const detail=summarizePossession(item,item.id,item.revision);
 const {days,daily}=possessionCosts(detail,today);
 const money=(amount:number)=>displayMoney(amount,item.currency);
 const timeline=item.events.filter(event=>event.type!=='use').reverse().sort((a,b)=>b.date.localeCompare(a.date));
 const recent=timeline[0];
 const deadlines=possessionDeadlines(detail).sort((a,b)=>a.date.localeCompare(b.date));
 const nextDeadline=deadlines.find(value=>value.date>=today)??deadlines.at(-1);
 const remaining=nextDeadline?daysBetween(today,nextDeadline.date):null;
 const attention=remaining!==null&&remaining>=0&&remaining<=30;
 const deadlineSummary=nextDeadline
  ? [nextDeadline.label,remaining===0?'今天':attention?'还剩 '+remaining+' 天':nextDeadline.date<today?'已过期':nextDeadline.date].join(' · ')
  : item.care?.seller??'购买渠道、退货、保修和保质期';
 const fileCount=(item.attachments?.length??0)+(item.care?.proof?1:0);
 const fileKinds=new Set(item.attachments?.map(file=>file.kind));
 if(item.care?.proof)fileKinds.add('凭证');
 const attachmentSummary=fileCount?fileCount+' 个文件 · '+Array.from(fileKinds).join('、'):'凭证、说明书和其他文件';
 const timelineSummary=recent
  ? [recent.note||eventText[recent.type],('amount' in recent)?money(recent.amount):recent.date].join(' · ')
  : '购买 · '+item.purchaseDate;

 return <ControlI18n as="section" className="possession-detail" aria-label="物品详情">
  <div className="possession-detail-toolbar">
   <button type="button" className="quiet possession-back" onClick={onBack} disabled={disabled}><ArrowLeft size={16}/><LabelI18n text={"返回列表"}/></button>
   <button type="button" className="secondary" onClick={onEdit} disabled={disabled}><LabelI18n text={"编辑物品"}/></button>
   <details className="possession-detail-more" onKeyDown={event=>{
    if(event.key==='Escape'&&event.currentTarget.open){
     event.currentTarget.open=false;event.currentTarget.querySelector('summary')?.focus();
    }
   }}>
    <ControlI18n as="summary" aria-label="更多物品操作"><MoreHorizontal size={20} aria-hidden="true"/></ControlI18n>
    <div><button type="button" className="quiet possessions-danger" disabled={disabled} onClick={onDelete}><LabelI18n text={"删除物品"}/></button></div>
   </details>
  </div>

  <header className="possession-hero">
   <ItemCover item={item} banner/>
   <div className="possession-hero-title">
    <h2>{item.name}</h2>
    <div>{item.category&&<span>{item.category}</span>}<span className="possession-state" data-status={detail.status}>{statusText[detail.status]}</span></div>
   </div>
  </header>
  <div className="possession-cost-card">
   <dl>
    <div className="possession-daily"><dt><LabelI18n text={"日均成本"}/></dt><dd>{money(daily)}<small> <LabelI18n text={"/ 天"}/></small></dd></div>
    <div className="possession-cost-meta"><dt>{detail.endDate?'结算天数':'已持有'}</dt><dd>{number.format(days)} <LabelI18n text={"天"}/></dd></div>
    <div className="possession-cost-meta"><dt><LabelI18n text={"净成本"}/></dt><dd>{money(detail.net)}</dd></div>
   </dl>
  </div>

  <DetailGroup title="购买与到期" summary={deadlineSummary} icon={CalendarClock} attention={attention}>
   <dl className="possession-facts">
    <div><dt><LabelI18n text={"购买日期"}/></dt><dd><time dateTime={item.purchaseDate}>{item.purchaseDate}</time></dd></div>
    <div><dt><LabelI18n text={"原价"}/></dt><dd>{money(detail.price)}</dd></div>
    {item.care?.seller&&<div><dt><LabelI18n text={"购买渠道"}/></dt><dd>{item.care.seller}</dd></div>}
    {deadlines.map(deadline=><div key={deadline.kind}><dt>{deadline.label}</dt><dd><time dateTime={deadline.date}>{deadline.date}</time></dd></div>)}
    {item.care?.expiresOn&&<div><dt><LabelI18n text={"包装标注"}/></dt><dd>{item.care.expiresOn}</dd></div>}
    {item.care?.openedOn&&<div><dt><LabelI18n text={"开封日期"}/></dt><dd>{item.care.openedOn}{item.care.openMonths?' · 开封后 '+item.care.openMonths+' 个月':''}</dd></div>}
   </dl>
  </DetailGroup>
  <DetailGroup title="附件" summary={attachmentSummary} icon={Paperclip}>
   <AttachmentList item={item} manage={onManage} disabled={disabled}/>
  </DetailGroup>
  <DetailGroup title="收支与时间线" summary={timelineSummary} icon={History}>
   <dl className="possession-facts">
    <div><dt><LabelI18n text={"原价"}/></dt><dd>{money(detail.price)}</dd></div>
    {detail.fees>0&&<div><dt><LabelI18n text={"额外费用"}/></dt><dd>{money(detail.fees)}</dd></div>}
    {detail.status==='sold'&&<div><dt><LabelI18n text={"回收金额"}/></dt><dd>{money(detail.sale)}</dd></div>}
    {detail.endDate&&<div><dt><LabelI18n text={"结算至"}/></dt><dd>{detail.endDate}</dd></div>}
   </dl>
   <div className="possessions-actions">
    {possessionEventChoices(detail.status).map(action=><button key={action} type="button" className={action==='expense'?'secondary':'quiet'}
     disabled={disabled} onClick={()=>onEvent(action)}>{actionText[action]}</button>)}
   </div>
   <ControlI18n as="ol" className="possession-timeline" aria-label="物品时间线">
    {timeline.map(event=><li key={event.id}>
     <div><strong>{eventText[event.type]}</strong><time dateTime={event.date}>{event.date}</time>{'amount' in event&&<span>{money(event.amount)}</span>}
     {event.note&&<p>{event.note}</p>}</div>
     <button type="button" className="quiet" disabled={disabled} aria-label={'移除'+eventText[event.type]+'事件 '+event.date} onClick={()=>{if(confirmInterface('移除这条事件并重新计算成本？'))onRemoveEvent(event.id);}}><LabelI18n text={"移除"}/></button>
    </li>)}
    <li><div><strong><LabelI18n text={"购买"}/></strong><time dateTime={item.purchaseDate}>{item.purchaseDate}</time><span>{money(detail.price)}</span></div></li>
   </ControlI18n>
  </DetailGroup>
  {item.notes&&<section className="possession-detail-note"><h3><LabelI18n text={"备注"}/></h3><p className="possession-notes">{item.notes}</p></section>}
 </ControlI18n>;
}
