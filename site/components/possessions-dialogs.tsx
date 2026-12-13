'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect,useRef,useState,type ComponentProps,type FormEventHandler,type ReactNode } from 'react';
import { ImagePlus } from 'lucide-react';
import { LocalizedControl,UiText } from './language';
import { deviceToday } from '@/lib/meal-diary';
import { uploadPreview } from '@/lib/upload-preview';
import { decimalMoney,displayMoney,eventText,minorUnits,moneyCodes,possessionEventChoices,possessionAttachmentName,possessionInput,summarizePossession,validateTimeline,type Possession,type PossessionAction,type PossessionEvent,type PossessionInput,type PossessionFields } from '@/lib/possessions';
import { exportPossessionsCsv,previewPossessionsCsv } from '@/lib/possessions-csv';
import { AttachmentFields,attachmentUrl,type AttachmentDraft } from './possessions-attachments';
import { spaceApi } from './use-space-data';
import PhotoEditor, {usePhotoUrl} from './photo-editor';
import PhotoSourcePicker from './photo-source-picker';

const route='/api/possessions';
export const coverUrl=(id:string,cover:string)=>route+'/'+id+'/cover/'+cover;
export const savePossession=(id:string,revision:number,item:PossessionInput,writeId:string,options?:{importing?:true;editProfile?:true})=>
 spaceApi<{item?:Possession;duplicate:boolean}>(route+'/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,item,writeId,...options})});

export function downloadCsv(value:string,name:string) {
 const url=URL.createObjectURL(new Blob([value],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function Dialog({title,busy,onClose,onSubmit,action,children}:{
 title:string;busy:boolean;onClose:()=>void;onSubmit?:FormEventHandler<HTMLFormElement>;action?:ReactNode;children:ReactNode;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const opener=useRef<HTMLElement|null>(null);
 useEffect(()=>{
  if(!dialog.current||dialog.current.open)return;
  opener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dialog.current.showModal();
 },[]);
 function dismiss(){
  if(busy)return;
  dialog.current?.close();
  if(opener.current?.isConnected)opener.current.focus({preventScroll:true});
  onClose();
 }
 return <dialog ref={dialog} className="possessions-dialog" aria-label={title} onCancel={event=>{event.preventDefault();dismiss();}}>
  <form className="possessions-dialog-frame" onSubmit={onSubmit}>
   <header><h2>{title}</h2><button type="button" className="quiet" onClick={dismiss} disabled={busy}><LabelI18n text={"关闭"}/></button></header>
   <div className="possessions-dialog-body">{children}</div>
   {action&&<footer>{action}</footer>}
  </form>
 </dialog>;
}

function DateInput(props:Omit<ComponentProps<'input'>,'type'>){
 return <span className="possession-date-control"><input {...props} type="date"/></span>;
}

function useSave(itemId:string,revision:number,onSave:(item:Possession)=>void,editProfile?:true){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const writing=useRef(false),attempt=useRef<{value:string;writeId:string}|null>(null);
 async function submit(prepare:()=>Promise<PossessionInput>|PossessionInput){
  if(writing.current)return;
  writing.current=true;setBusy(true);setError('');
  try{
   const item=possessionInput.parse(await prepare()),problem=validateTimeline(item);
   if(problem)throw Error(problem);
   const value=JSON.stringify(item);
   if(attempt.current?.value!==value)attempt.current={value,writeId:crypto.randomUUID()};
   const result=await savePossession(itemId,revision,item,attempt.current.writeId,{editProfile});
   if(!result.item)throw Error('未收到保存结果，请重试。');
   onSave(result.item);
  }catch(e){setError((e as Error).message);}
  finally{writing.current=false;setBusy(false);}
 }
 return {busy,error,setError,submit};
}

export function ItemEditor({item,onClose,onSave,showAttachments,initialCategory=''}:{item?:Possession;initialCategory?:string;onClose:()=>void;onSave:(item:Possession)=>void;showAttachments?:boolean}){
 const [id]=useState(()=>item?.id??crypto.randomUUID());
 const [name,setName]=useState(item?.name??''),[date,setDate]=useState(item?.purchaseDate??deviceToday());
 const [price,setPrice]=useState(item?decimalMoney(item.price):''),[currency,setCurrency]=useState<PossessionFields['currency']>(item?.currency??'CNY');
 const [category,setCategory]=useState(item?.category??initialCategory),[notes,setNotes]=useState(item?.notes??'');
 const [photo,setPhoto]=useState<File|null>(null),[sourcePhoto,setSourcePhoto]=useState<File|null>(null),[clear,setClear]=useState(false);
 const photoPreview=usePhotoUrl(photo);
 const [clearProof,setClearProof]=useState(false);
 const [attachments,setAttachments]=useState<AttachmentDraft[]>(()=>item?.attachments?.map(info=>({info}))??[]);
 const uploadedFiles=useRef(new Set<string>());
 const [care,setCare]=useState(item?.care??{});
 const upload=useRef<{file:File;id:string}|null>(null);
 const {busy,error,setError,submit}=useSave(id,item?.revision??0,onSave,true);
 function save(event:React.FormEvent){
  event.preventDefault();
  if(sourcePhoto)return;
  const amount=minorUnits(price);
  if(amount===null){setError('实付金额须为非负数字，最多两位小数。');return;}
  const files=attachments.map(({info})=>({...info,name:info.name.trim()}));
  if(files.some(file=>!possessionAttachmentName.safeParse(file.name).success)){setError('请输入有效的附件名称，最多 180 个字符。');return;}
  void submit(async()=>{
   let cover=clear?null:item?.cover??null;
   const details={...care,proof:clearProof?undefined:care.proof};
   const next={name,purchaseDate:date,price:amount,currency,category,notes,cover,pinned:item?.pinned,
    trackingSince:item?.trackingSince,
    care:Object.values(details).some(Boolean)?details:undefined,
    attachments:files,events:item?.events??[]};
   const problem=validateTimeline(next);
   if(problem)throw Error(problem);
   if(photo){
    if(upload.current?.file!==photo){
     const image=await uploadPreview(photo,{maxSide:1200});
     const uploadId=crypto.randomUUID();
     await spaceApi(coverUrl(id,uploadId),{method:'PUT',headers:{'Content-Type':'image/jpeg'},body:image});
     upload.current={file:photo,id:uploadId};
    }
    cover=upload.current.id;
   }
   for(const {info,file} of attachments){
    if(!file||uploadedFiles.current.has(info.id))continue;
    await spaceApi(attachmentUrl(id,info.id),{method:'PUT',headers:{'Content-Type':info.mime},body:file});
    uploadedFiles.current.add(info.id);
   }
   return {...next,cover};
  });
 }
 return <Dialog title={item?'编辑物品':'添加物品'} busy={busy} onClose={onClose} onSubmit={save}
  action={<button type="submit" className="primary" disabled={busy||!!sourcePhoto||!name.trim()}>{busy?<LabelI18n text={"正在保存…"}/>:'保存物品'}</button>}>
  <fieldset disabled={busy}>
   <label><LabelI18n text={"物品名"}/><input required maxLength={120} value={name} onChange={event=>setName(event.target.value)}/></label>
   <div className="possessions-form-columns">
    <label><LabelI18n text={"实付金额"}/><input required inputMode="decimal" placeholder="0.00" value={price} onChange={event=>setPrice(event.target.value)}/></label>
    <label><LabelI18n text={"币种"}/><select value={currency} disabled={!!item} onChange={event=>setCurrency(event.target.value as typeof currency)}>{moneyCodes.map(code=><option key={code}>{code}</option>)}</select></label>
    <label><LabelI18n text={"购买日期"}/><DateInput required max={deviceToday()} value={date} onChange={event=>setDate(event.target.value)}/></label>
   </div>
   <label><LabelI18n text={"分类"}/><ControlI18n as="input" maxLength={60} value={category} onChange={event=>setCategory(event.target.value)} placeholder="例如摄影器材"/></label>
   <label><LabelI18n text={"备注"}/><textarea rows={3} maxLength={3000} value={notes} onChange={event=>setNotes(event.target.value)}/></label>
   <div className="possession-photo-picker">
    <span><UiText text="物品照片"/></span>
    {photoPreview&&<LocalizedControl as="img" className="possession-photo-preview" src={photoPreview} alt="已应用的物品照片"/>}
    <LocalizedControl as={PhotoSourcePicker} label={photo||item?.cover&&!clear?'更换照片':'选择照片'} disabled={busy} onFile={file=>{
     if(file.size>20*1024*1024){setError('请选择 20 MB 内的照片。');return;}
     setError('');setSourcePhoto(file);
    }}><ImagePlus size={16}/><UiText text={photo||item?.cover&&!clear?'更换照片':'选择照片'}/></LocalizedControl>
   </div>
   {sourcePhoto&&<PhotoEditor file={sourcePhoto} fitSubject
    onUse={file=>{setPhoto(file);setClear(false);setSourcePhoto(null);}}
    onCancel={()=>setSourcePhoto(null)}/>}
   {!!(photo||item?.cover&&!clear)&&<button type="button" className="quiet" onClick={()=>{setPhoto(null);setClear(true);}}><LabelI18n text={"移除照片"}/></button>}
   <details className="possession-form-details">
    <summary><LabelI18n text={"购买与售后"}/></summary>
    <label><LabelI18n text={"购买渠道"}/><input maxLength={120} value={care.seller??''} onChange={event=>setCare({...care,seller:event.target.value||undefined})}/></label>
    <div className="possession-date-pair">
     <label><LabelI18n text={"退货截止日"}/><DateInput value={care.returnBy??''} onChange={event=>setCare({...care,returnBy:event.target.value||undefined})}/></label>
     <label><LabelI18n text={"保修到期日"}/><DateInput value={care.warrantyUntil??''} onChange={event=>setCare({...care,warrantyUntil:event.target.value||undefined})}/></label>
    </div>
   </details>
   <details className="possession-form-details">
    <summary><LabelI18n text={"保质期与开封"}/></summary>
    <label><LabelI18n text={"包装标注的到期日"}/><DateInput value={care.expiresOn??''} onChange={event=>setCare({...care,expiresOn:event.target.value||undefined})}/></label>
    <div className="possession-date-pair">
     <label><LabelI18n text={"开封日期"}/><DateInput max={deviceToday()} value={care.openedOn??''} onChange={event=>setCare({...care,openedOn:event.target.value||undefined})}/></label>
     <label><LabelI18n text={"开封后期限（月）"}/><ControlI18n as="input" type="number" min={1} max={120} step={1} placeholder="例如 12M 填 12" value={care.openMonths??''} onChange={event=>setCare({...care,openMonths:event.target.value?Number(event.target.value):undefined})}/></label>
    </div>
    <small><LabelI18n text={"两个期限都填时，保质期待办按较早的日期提醒。"}/></small>
   </details>
   <AttachmentFields itemId={id} drafts={attachments} legacy={clearProof?undefined:care.proof} initiallyOpen={showAttachments}
    change={setAttachments} clearLegacy={()=>setClearProof(true)} onError={setError}/>
  </fieldset>
  {error&&<p className="possessions-error" role="alert">{error}</p>}
 </Dialog>;
}

export function EventEditor({item,initialType,onClose,onSave}:{item:Possession;initialType:PossessionAction;onClose:()=>void;onSave:(item:Possession)=>void}){
 const summary=summarizePossession(item,item.id,item.revision);
 const [eventId]=useState(()=>crypto.randomUUID());
 const [type,setType]=useState(initialType),[date,setDate]=useState(deviceToday());
 const [amount,setAmount]=useState(''),[note,setNote]=useState('');
 const {busy,error,setError,submit}=useSave(item.id,item.revision,onSave);
 const choices=possessionEventChoices(summary.status);
 function save(event:React.FormEvent){
  event.preventDefault();
  const base={id:eventId,date,note};
  let entry:PossessionEvent;
  if(type==='retire')entry={...base,type};
  else{
   const value=minorUnits(amount);
   if(value===null||(type==='expense'&&value===0)){setError('请填写有效金额，最多两位小数。');return;}
   entry={...base,type,amount:value};
  }
  void submit(()=>({...item,events:[...item.events,entry]}));
 }
 return <Dialog title="添加事件" busy={busy} onClose={onClose} onSubmit={save}
  action={<button className="primary" type="submit" disabled={busy}>{busy?<LabelI18n text={"正在保存…"}/>:'保存事件'}</button>}>
  <fieldset disabled={busy}>
   <label><LabelI18n text={"事件类型"}/><select value={type} onChange={event=>{
    const next=event.target.value as typeof type;
    setType(next);setDate(deviceToday());
   }}>{choices.map(value=><option key={value} value={value}>{eventText[value]}</option>)}</select></label>
   <label><LabelI18n text={"事件日期"}/><DateInput required min={item.purchaseDate} max={deviceToday()} value={date} onChange={event=>setDate(event.target.value)}/></label>
   {(type==='expense'||type==='sale')&&<label>{type==='expense'?'费用金额':<LabelI18n text={"回收金额"}/>}（{item.currency}）<input required inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)}/></label>}
   <label><LabelI18n text={"事件备注"}/><input maxLength={300} value={note} onChange={event=>setNote(event.target.value)} placeholder={type==='expense'?'例如维修、配件或保养':''}/></label>
  </fieldset>
  {error&&<p className="possessions-error" role="alert">{error}</p>}
 </Dialog>;
}

export function CsvImport({initialFile,onClose,onImported}:{initialFile?:File;onClose:()=>void;onImported:()=>void}){
 const [preview,setPreview]=useState<Awaited<ReturnType<typeof previewPossessionsCsv>>|null>(null),[error,setError]=useState('');
 const [busy,setBusy]=useState(false),[result,setResult]=useState<Record<string,'saved'|'duplicate'>>({}),[failures,setFailures]=useState<Record<string,string>>({});
 const [limit,setLimit]=useState(12);
 const ready=preview?.items.filter(row=>!result[row.id])??[];
 const adopted=useRef<File|null>(null);
 useEffect(()=>{if(initialFile&&initialFile!==adopted.current){adopted.current=initialFile;void choose(initialFile);}},[initialFile]);
 async function choose(file:File){
  setPreview(null);setError('');setFailures({});setResult({});setLimit(12);setBusy(true);
  try{
   if(file.size>1024*1024)throw Error('CSV 不能超过 1 MB。');
   setPreview(await previewPossessionsCsv(await file.text()));
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 async function run(){
  setBusy(true);setError('');
  try{
   for(let i=0;i<ready.length;i+=4){
    const group=ready.slice(i,i+4);
    const results=await Promise.allSettled(group.map(row=>savePossession(row.id,0,row.item,crypto.randomUUID(),{importing:true})));
    setResult(old=>{
     const next={...old};
     results.forEach((response,index)=>{if(response.status==='fulfilled')next[group[index].id]=response.value.duplicate?'duplicate':'saved';});
     return next;
    });
    setFailures(old=>{
     const next={...old};
     results.forEach((response,index)=>{
      if(response.status==='rejected')next[group[index].id]=String(response.reason?.message??'保存失败');
      else delete next[group[index].id];
     });
     return next;
    });
    if(!navigator.onLine)break;
   }
  }finally{setBusy(false);onImported();}
 }
 return <Dialog title="导入 CSV" busy={busy} onClose={onClose}
  action={preview&&<button className="primary" type="button" disabled={busy||!ready.length} onClick={()=>void run()}>{busy?'正在导入…':'确认导入 '+ready.length+' 件'}</button>}>
  <p><LabelI18n text={"支持 UTF-8 CSV。必填物品名、购买日期和实付金额，币种留空按 CNY。松间导出的 CSV 也能导入。照片和附件文件保留在原物品中。"}/></p>
  <button className="quiet" type="button" onClick={()=>downloadCsv(exportPossessionsCsv([]),'松间物品账本-模板.csv')}><LabelI18n text={"下载模板"}/></button>
  <label className="possession-csv-file"><LabelI18n text={"选择 CSV"}/><input type="file" data-assistant-import accept=".csv,text/csv" disabled={busy} onChange={event=>{const file=event.target.files?.[0];if(file)void choose(file);event.target.value='';}}/></label>
  {error&&<p className="possessions-error" role="alert">{error}</p>}
  {busy&&!preview&&<p role="status"><LabelI18n text={"正在读取 CSV…"}/></p>}
  {preview&&<>
   <p>{preview.items.length} <LabelI18n text={"件可导入 ·"}/> {preview.issues.length} <LabelI18n text={"行有问题"}/></p>
   <ul className="possession-import-list">
    {preview.issues.slice(0,limit).map(issue=><li key={issue.row} className="possessions-error"><LabelI18n text={"第"}/> {issue.row} <LabelI18n text={"行 ·"}/> {issue.message}</li>)}
    {preview.items.slice(0,limit).map(({id,row,item})=><li key={id}><strong>{item.name}</strong> <span>{item.purchaseDate} · {displayMoney(item.price,item.currency)}</span>
     {failures[id]&&<small className="possessions-error"><LabelI18n text={"第"}/> {row} <LabelI18n text={"行 ·"}/> {failures[id]}</small>}</li>)}
   </ul>
   {Math.max(preview.items.length,preview.issues.length)>limit&&<button className="quiet" type="button" onClick={()=>setLimit(n=>n+40)}><LabelI18n text={"显示更多"}/></button>}
   <p role="status"><LabelI18n text={"已导入"}/> {Object.values(result).filter(value=>value==='saved').length} <LabelI18n text={"· 已存在"}/> {Object.values(result).filter(value=>value==='duplicate').length} <LabelI18n text={"· 失败"}/> {Object.keys(failures).length}</p>
  </>}
 </Dialog>;
}
