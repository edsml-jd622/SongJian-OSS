import { financeEntryColumns, financeSubscriptionColumns } from './finance-data';
import { financeDate, financeKinds, financeMoney, financePeriods, type FinanceEntry, type FinanceSubscription } from './finance';
import { legacyPetProfile, petEventKinds, petProfile, readPetEvents } from './life-organizer';
import { mediaKind, mediaLabels, mediaStatus, readMediaDetail } from './media-library';
import { recordRevision, type LifeRecord } from './record';
import type { ModuleAction, RecordEditTarget } from './assistant-module-actions';

export type RecordEdit = Extract<ModuleAction, {kind:'financeEntryEdit'|'subscriptionEdit'|'mediaEdit'|'petEventDone'}>;
type ReviewRow = RecordEditTarget['rows'][number];
type PetRow = {id:string; payload:string; revision:number; write_id:string};
type FinanceEntryRow = FinanceEntry & {write_id:string};
type SubscriptionRow = FinanceSubscription & {write_id:string};

const mediaColumns = 'id,kind,title,date,status,detail,image_id AS imageId,published,created_at AS createdAt';
const mediaFilter = "kind IN ('book','movie','music','game')";
const petColumns = 'id,payload,revision,write_id';

export function readFinanceEditEntry(db:D1Database,id:string) {
 return db.prepare(`SELECT ${financeEntryColumns},write_id FROM finance_entries WHERE id=?`).bind(id).first<FinanceEntryRow>();
}
export function readFinanceEditSubscription(db:D1Database,id:string) {
 return db.prepare(`SELECT ${financeSubscriptionColumns},write_id FROM finance_subscriptions WHERE id=?`).bind(id).first<SubscriptionRow>();
}
export function readMediaEditRecord(db:D1Database,id:string) {
 return db.prepare(`SELECT ${mediaColumns} FROM records WHERE id=? AND ${mediaFilter}`).bind(id).first<LifeRecord>();
}
export function readPetEditProfile(db:D1Database,id:string) {
 return db.prepare(`SELECT ${petColumns} FROM pet_profiles WHERE id=?`).bind(id).first<PetRow>();
}

export function editablePetProfile(payload:string) {
 const raw:unknown = JSON.parse(payload);
 const current = petProfile.safeParse(raw);
 if (current.success) return current.data;
 const legacy = legacyPetProfile.safeParse(raw);
 if (!legacy.success) return null;
 const {dewormedOn,dewormDue,...profile} = legacy.data;
 return {...profile,events:readPetEvents({dewormedOn,dewormDue})};
}

export function subscriptionEditDate(current:FinanceSubscription,change:RecordEditOf<'subscriptionEdit'>['changes']) {
 if (change.dueDay === undefined) return change.dueDate ?? current.dueDate;
 const date = current.dueDate.slice(0,8)+String(change.dueDay).padStart(2,'0');
 return (change.period??current.period) !== 'weekly' && financeDate.safeParse(date).success ? date : null;
}

type RecordEditOf<K extends RecordEdit['kind']> = Extract<RecordEdit,{kind:K}>;
export function financeEntryEditAllowed(current:FinanceEntry,change:RecordEditOf<'financeEntryEdit'>['changes']) {
 return current.kind === 'income' || change.amount === undefined && change.currency === undefined;
}

function details(answer:string) {
 return {answer,moduleNeedsDetails:true as const};
}
function choose(subject:string,candidates:string[],hint:string) {
 return details(candidates.length
  ? '找到多条'+subject+'。请补充'+hint+'。\n'+candidates.map(value=>'• '+value).join('\n')
  : '找不到符合条件的'+subject+'，请核对模块里显示的名称和日期。');
}
function difference(rows:ReviewRow[],label:string,before:string,after:string) {
 if (before !== after) rows.push([label,before+' → '+after]);
}
const unchanged = () => details('这条记录已经是你指定的值。');

export async function reviewRecordEdit(db:D1Database,action:RecordEdit):Promise<{recordEditTarget:RecordEditTarget}|ReturnType<typeof details>> {
 switch (action.kind) {
  case 'financeEntryEdit': {
   const {name,date=null,entryKind=null,account=null,changes} = action;
   const {results} = await db.prepare(`SELECT ${financeEntryColumns} FROM finance_entries WHERE lower(trim(name))=lower(?)
    AND (? IS NULL OR entry_date=?) AND (? IS NULL OR kind=?) AND (? IS NULL OR lower(trim(account))=lower(?))
    ORDER BY entry_date DESC,id LIMIT 6`).bind(name,date,date,entryKind,entryKind,account,account).all<FinanceEntry>();
   const identify = (row:FinanceEntry) => [financeKinds[row.kind],row.date,financeMoney(row.amount,row.currency),row.account].filter(Boolean).join(' · ');
   if (results.length !== 1) return choose('流水',results.map(identify),'日期、收支类型或账户');
   const row = results[0];
   if (!financeEntryEditAllowed(row,changes)) return details('请从记账页打开支出，再更正金额。你可以在这里更正这笔流水的分类。');
   const rows:ReviewRow[] = [['流水',row.name],['原记录',identify(row)]];
   if (changes.amount !== undefined || changes.currency !== undefined) {
    difference(rows,'金额',financeMoney(row.amount,row.currency),financeMoney(changes.amount??row.amount,changes.currency??row.currency));
   }
   if (changes.category !== undefined) difference(rows,'分类',row.category,changes.category);
   if (changes.name !== undefined) difference(rows,'名称',row.name,changes.name);
   if (changes.date !== undefined) difference(rows,'入账日期',row.date,changes.date);
   if (changes.account !== undefined) difference(rows,'账户',row.account||'未填写',changes.account||'未填写');
   if (changes.note !== undefined && changes.note!==row.note) rows.push(['备注',shortText(row.note)+' → '+shortText(changes.note)]);
   if (rows.length === 2) return unchanged();
   return {recordEditTarget:{id:row.id,version:{kind:'revision',revision:row.revision},rows}};
  }
  case 'subscriptionEdit': {
   const {name,currentDueDate=null,changes} = action;
   const {results} = await db.prepare(`SELECT ${financeSubscriptionColumns} FROM finance_subscriptions WHERE lower(trim(name))=lower(?)
    AND (? IS NULL OR due_date=?) ORDER BY due_date,id LIMIT 6`).bind(name,currentDueDate,currentDueDate).all<FinanceSubscription>();
   const identify = (row:FinanceSubscription) => [row.dueDate,financeMoney(row.amount,row.currency),financePeriods[row.period]].join(' · ');
   if (results.length !== 1) return choose('订阅',results.map(identify),'原下次扣款日期');
   const row = results[0];
   const dueDate = subscriptionEditDate(row,changes);
   if (!dueDate) return details('无法按这个日号调整，请给出完整的下次扣款日期。');
   const rows:ReviewRow[] = [['订阅',row.name],['周期',financePeriods[row.period]]];
   if (changes.amount !== undefined || changes.currency !== undefined) {
    difference(rows,'价格',financeMoney(row.amount,row.currency),financeMoney(changes.amount??row.amount,changes.currency??row.currency));
   }
   if (changes.name!==undefined) difference(rows,'名称',row.name,changes.name);
   if (changes.period !== undefined) difference(rows,'新周期',financePeriods[row.period],financePeriods[changes.period]);
   if (changes.account !== undefined) difference(rows,'账户',row.account||'未填写',changes.account||'未填写');
   if (changes.category!==undefined) difference(rows,'分类',row.category,changes.category);
   if (changes.note!==undefined && changes.note!==row.note) rows.push(['备注',shortText(row.note)+' → '+shortText(changes.note)]);
   difference(rows,'下次扣款',row.dueDate,dueDate);
   if (rows.length === 2) return unchanged();
   return {recordEditTarget:{id:row.id,version:{kind:'revision',revision:row.revision},rows}};
  }
  case 'mediaEdit': {
   const {title,type=null,date=null,changes} = action;
   const {results} = await db.prepare(`SELECT ${mediaColumns} FROM records WHERE lower(trim(title))=lower(?)
    AND ${mediaFilter} AND (? IS NULL OR kind=?) AND (? IS NULL OR date=?) ORDER BY date DESC,id LIMIT 6`)
    .bind(title,type,type,date,date).all<LifeRecord>();
   const identify = (row:LifeRecord) => (mediaKind(row.kind)?mediaLabels[row.kind].section+' · ':'')+row.date;
   const row = results[0];
   if (results.length !== 1 || !mediaKind(row.kind)) return choose('收藏',results.map(identify),'作品类型或记录日期');
   const rows:ReviewRow[] = [['作品',row.title],['原记录',identify(row)]];
   if (changes.status !== undefined && changes.status !== row.status) {
    rows.push(['状态',mediaStatus(row.kind,row.status)+' → '+mediaStatus(row.kind,changes.status)]);
   }
   const rating = readMediaDetail(row.detail).media?.rating ?? null;
   const stars = (value:number|null) => value===null?'未评分':value+' / 5';
   if (changes.rating !== undefined) difference(rows,'评分',stars(rating),stars(changes.rating));
   if (changes.notes !== undefined && changes.notes!==readMediaDetail(row.detail).notes) {
    rows.push(['短评',shortText(readMediaDetail(row.detail).notes)+' → '+shortText(changes.notes)]);
   }
   if (rows.length === 2) return unchanged();
   let detail = row.detail;
   if (changes.rating !== undefined || changes.notes !== undefined) {
    const data = JSON.parse(row.detail);
    if (changes.rating !== undefined) data.media = {...data.media,rating:changes.rating};
    if (changes.notes !== undefined) data.notes = changes.notes;
    detail = JSON.stringify(data);
   }
   const [before,after] = await Promise.all([recordRevision(row),recordRevision({...row,detail,status:changes.status??row.status})]);
   return {recordEditTarget:{id:row.id,version:{kind:'media',before,after,imageId:row.imageId},rows}};
  }
  case 'petEventDone': {
   const {petName,type,date,title} = action;
   const {results} = await db.prepare(`SELECT ${petColumns} FROM pet_profiles WHERE lower(trim(json_extract(payload,'$.name')))=lower(?) LIMIT 2`)
    .bind(petName).all<PetRow>();
   if (results.length !== 1) return details(results.length?'有同名宠物，请在宠物页确认档案名称。':'找不到这个宠物，请告诉我档案上的完整名称。');
   const row = results[0];
   const profile = editablePetProfile(row.payload);
   if (!profile) return details('暂时无法读取这个宠物档案。');
   const matches = profile.events.filter(event=>(!type||event.kind===type) && (!date||event.date===date)
    && (!title||[event.title,petEventKinds[event.kind]].some(value=>value.toLowerCase()===title.toLowerCase())));
   const planned = matches.filter(event=>event.status==='planned');
   const identify = (event:typeof matches[number]) => (event.title||petEventKinds[event.kind])+' · '+event.date;
   if (!planned.length && matches.length) return details('符合条件的照护已标为完成。');
   if (planned.length !== 1) return choose('计划中的照护',planned.slice(0,6).map(identify),'照护项目或原计划日期');
   return {recordEditTarget:{id:row.id,version:{kind:'pet',revision:row.revision,eventId:planned[0].id},
    rows:[['宠物',profile.name],['照护',identify(planned[0])],['状态','计划中 → 已完成']]}};
  }
 }
}

function shortText(value:string) {
 return value ? (value.length>1000?value.slice(0,999)+'…':value) : '未填写';
}
