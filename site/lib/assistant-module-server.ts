import { authorizeOwner } from './owner';
import { readOpenGymProfile, putState } from './open-gym/server.mjs';
import { readPhotographySettings } from './photography-server';
import { financeEntryInput, financeSubscriptionInput } from './finance';
import { scheduleFields } from './life-organizer';
import type { ModuleDraft } from './assistant-module-actions';
import { editablePetProfile, financeEntryEditAllowed, readFinanceEditEntry, readFinanceEditSubscription,
 readMediaEditRecord, readPetEditProfile, subscriptionEditDate } from './assistant-record-edit';
import { PUT as saveJournal } from '@/app/api/journal/[[...path]]/route';
import { POST as saveRecord } from '@/app/api/records/route';
import { PATCH as editRecord } from '@/app/api/records/[id]/route';
import { PUT as savePossession } from '@/app/api/possessions/[[...path]]/route';
import { POST as saveFinance } from '@/app/api/finance/route';
import { POST as saveOrganizer } from '@/app/api/life-organizer/[module]/route';
import { PUT as savePhotography } from '@/app/api/photography/route';
import { foodRevision } from './meal-composition';
import { editPersonalFood } from './assistant-food-unit-edit';
import { saveLibraryEdit } from './assistant-edit-undo';
import { POST as saveFood } from '@/app/api/foods/route';
import { recordRevision } from './record';
import { applyExpansion, expansionAction } from './assistant-expansion-server';

function moduleRequest(request: Request, path: string, method: 'POST' | 'PUT' | 'PATCH', body: unknown) {
 const headers = new Headers(request.headers);
 headers.delete('Content-Length');
 headers.set('Content-Type', 'application/json');
 return new Request(new URL(path, request.url), { method, headers, body: JSON.stringify(body) });
}
function fail(error: string, status: number) {
 return Response.json({ error }, { status });
}

export async function applyModuleDraft(db: D1Database, request: Request, draft: ModuleDraft, createdAt: number) {
 const { id, action, target } = draft;
 if (expansionAction(action)) return applyExpansion(db,request,{...draft,action});
 const edit = draft.recordEditTarget;
 const bodyBlocks = (text: string) => text.split(/\r?\n/).map(line => ({
  type: 'paragraph', ...(line ? { content: [{ type: 'text', text: line }] } : {}),
 }));
 const petContext = { params: Promise.resolve({ module: 'pets' }) };
 switch (action.kind) {
  case 'financeEntryEdit': {
   if (edit?.version.kind !== 'revision') return fail('请重新选择要更正的流水。',409);
   const row = await readFinanceEditEntry(db,edit.id);
   const {changes} = action;
   if (row?.write_id === id) return Response.json({ok:true});
   if (!row || row.revision !== edit.version.revision || !financeEntryEditAllowed(row,changes)) {
    return fail('流水已更新，请重新生成草稿。',409);
   }
   const data = financeEntryInput.safeParse({...row,...changes});
   if (!data.success) return fail('无法读取这笔流水。',409);
   return saveFinance(moduleRequest(request,'/api/finance','POST',{action:'entry',id:edit.id,
    revision:row.revision,writeId:id,data:data.data}));
  }
  case 'subscriptionEdit': {
   if (edit?.version.kind !== 'revision') return fail('请重新选择要更正的订阅。',409);
   const row = await readFinanceEditSubscription(db,edit.id);
   if (row?.write_id === id) return Response.json({ok:true});
   if (!row || row.revision !== edit.version.revision) return fail('订阅已更新，请重新生成草稿。',409);
   const dueDate = subscriptionEditDate(row,action.changes);
   const data = financeSubscriptionInput.safeParse({...row,...action.changes,dueDate});
   if (!data.success) return fail('无法读取这条订阅。',409);
   return saveFinance(moduleRequest(request,'/api/finance','POST',{action:'subscription',id:edit.id,
    revision:row.revision,writeId:id,data:data.data}));
  }
  case 'mediaEdit': {
   if (edit?.version.kind !== 'media') return fail('请重新选择要更正的收藏。',409);
   const {before,after,imageId} = edit.version;
   const row = await readMediaEditRecord(db,edit.id);
   const revision = row && row.imageId===imageId ? await recordRevision(row) : null;
   if (revision===after) return Response.json({ok:true});
   if (revision!==before) return fail('收藏已更新，请重新生成草稿。',409);
   const {status,rating,notes} = action.changes;
   const response = await editRecord(moduleRequest(request,'/api/records/'+edit.id,'PATCH',{
    expected:before,expectedImageId:imageId,status,mediaRating:rating,notes,
   }),{params:Promise.resolve({id:edit.id})});
   if (response.status!==409) return response;
   const saved = await readMediaEditRecord(db,edit.id);
   return saved && saved.imageId===imageId && await recordRevision(saved)===after ? Response.json({ok:true}) : response;
  }
  case 'petEventDone': {
   if (edit?.version.kind !== 'pet') return fail('请重新选择宠物照护。',409);
   const {eventId,revision} = edit.version;
   const row = await readPetEditProfile(db,edit.id);
   if (row?.write_id===id) return Response.json({ok:true});
   if (!row || row.revision!==revision) return fail('宠物档案已更新，请重新生成草稿。',409);
   const data = editablePetProfile(row.payload);
   if (!data?.events.some(event=>event.id===eventId && event.status==='planned')) return fail('这个照护项目已更新，请重新生成草稿。',409);
   const events = data.events.map(event=>event.id===eventId?{...event,status:'done'}:event);
   return saveOrganizer(moduleRequest(request,'/api/life-organizer/pets','POST',{
    action:'save',id:edit.id,revision,writeId:id,data:{...data,events},
   }),petContext);
  }
  case 'foodNutrition':
  case 'foodUnit': {
   const target=draft.foodTarget;
   if(!target)return fail('请重新生成食物草稿。',409);
   const row=await db.prepare('SELECT food,created_at FROM favorite_foods WHERE id=?').bind(target.id).first<{food:string;created_at:string}>();
   if(!row)return fail('这个个人食物已被移除。',409);
   const revision=await foodRevision(row.food);
   if(revision===target.after)return Response.json({ok:true});
   if(revision!==target.before)return fail('食物已被修改，请重新核对食物草稿。',409);
   const updated=editPersonalFood(row.food,action);
   if(!updated.food)return fail(updated.error,409);
   return saveLibraryEdit(db,'favorite_foods',id,target.id,row.food,JSON.stringify(updated.food),row.created_at);
  }
  case 'journal': {
   const content = { type: 'doc', content: bodyBlocks(action.body) };
   return saveJournal(moduleRequest(request, '/api/journal/'+id, 'PUT', { title: action.title, date: action.date, revision: 0, writeId: id, content }));
  }
  case 'journalAppend': {
   if (!target) return fail('请重新选择日记。', 409);
   const row = await db.prepare('SELECT date,title,content,revision,write_id FROM journal_entries WHERE id=?').bind(target.id)
    .first<{ date: string; title: string; content: string; revision: number; write_id: string }>();
   if (row?.write_id === id) return Response.json({ ok: true });
   if (!row || row.revision !== target.revision) return fail('日记已更新，请重新生成草稿。', 409);
   const previous = JSON.parse(row.content);
   const content = { ...previous, content: [...(previous.content ?? []), ...bodyBlocks(action.body)] };
   return saveJournal(moduleRequest(request, '/api/journal/'+target.id, 'PUT', { title: row.title, date: row.date, revision: row.revision, writeId: id, content }));
  }
  case 'taskDone': {
   if (!target) return fail('请重新选择待办。', 409);
   const row = await db.prepare("SELECT payload,revision,write_id FROM schedule_entries WHERE id=? AND kind='task' AND repeats='none'").bind(target.id)
    .first<{ payload: string; revision: number; write_id: string }>();
   if (row?.write_id === id) return Response.json({ ok: true });
   if (!row || row.revision !== target.revision) return fail('待办已更新，请重新生成草稿。', 409);
   const data = scheduleFields.safeParse({ ...JSON.parse(row.payload), done: true });
   if (!data.success) return fail('无法读取待办。', 409);
   return saveOrganizer(moduleRequest(request, '/api/life-organizer/schedule', 'POST', {
    action: 'save', id: target.id, revision: target.revision, writeId: id, data: data.data,
   }), { params: Promise.resolve({ module: 'schedule' }) });
  }
  case 'subscriptionState': {
   if (!target) return fail('请重新选择订阅。', 409);
   const row = await readFinanceEditSubscription(db,target.id);
   if (row?.write_id === id) return Response.json({ ok: true });
   if (!row || row.revision !== target.revision) return fail('订阅已更新，请重新生成草稿。', 409);
   const data = financeSubscriptionInput.safeParse({ ...row, state: action.state });
   if (!data.success) return fail('无法读取这条订阅。', 409);
   return saveFinance(moduleRequest(request, '/api/finance', 'POST', { action: 'subscription', id: target.id, revision: target.revision, writeId: id, data: data.data }));
  }
  case 'media':
   return saveRecord(moduleRequest(request, '/api/records', 'POST', {
    kind: action.type, title: action.title, date: action.date, status: action.status,
    mediaRequestId: id, detail: { notes: action.notes, media: { rating: action.rating } },
   }));
  case 'possession':
   return savePossession(moduleRequest(request, '/api/possessions/'+id, 'PUT', {
    revision: 0, writeId: id, item: { name: action.name, purchaseDate: action.date, price: action.amount, currency: action.currency, category: action.category, notes: action.notes },
   }));
  case 'subscription':
   return saveFinance(moduleRequest(request, '/api/finance', 'POST', { action: 'subscription', id, revision: null, writeId: id, data: { ...action.data, state: 'active' } }));
  case 'income':
   return saveFinance(moduleRequest(request, '/api/finance', 'POST', { action: 'entry', id, revision: null, writeId: id, data: { ...action.data, kind: 'income' } }));
  case 'pet':
   return saveOrganizer(moduleRequest(request, '/api/life-organizer/pets', 'POST', {
    action: 'save', id, revision: null, writeId: id,
    data: { name: action.name, species: action.species, breed: action.breed, note: action.note, sex: 'unknown', birthday: '', adopted: '', events: [] },
   }), petContext);
  case 'petEvent': {
   if (!target) return fail('请重新选择宠物。', 409);
   const row = await readPetEditProfile(db,target.id);
   if (!row) return fail('宠物档案不存在。', 404);
   const data = editablePetProfile(row.payload);
   if (!data) return fail('无法读取宠物档案。', 409);
   if (data.events.some(event => event.id === id)) return Response.json({ ok: true });
   if (row.revision !== target.revision || data.name.toLowerCase() !== action.petName.toLowerCase()) return fail('宠物档案已有更新，请重新生成草稿。', 409);
   const event = { id, kind: action.type, date: action.date, status: action.status, title: action.title, note: action.note };
   return saveOrganizer(moduleRequest(request, '/api/life-organizer/pets', 'POST', {
    action: 'save', id: target.id, revision: target.revision, writeId: id, data: { ...data, events: [...data.events, event] },
   }), petContext);
  }
  case 'album': {
   const denied = await authorizeOwner(request, true);
   if (denied) return denied;
   const { settings, revision } = await readPhotographySettings();
   if (settings.series.some(album => album.id === id)) return Response.json({ ok: true });
   const album = { id, title: action.title, subtitle: action.subtitle, intro: action.intro, group: 'series',
    published: false, coverId: null, videoId: null, photoIds: [] };
   return savePhotography(moduleRequest(request, '/api/photography', 'PUT', { expected: revision, settings: { ...settings, series: [...settings.series, album] } }));
  }
  case 'food':
   return saveFood(moduleRequest(request, '/api/foods', 'POST', {
    version: 1, name: action.name, basis: { amount: action.amount, unit: action.unit }, nutrition: action.nutrition, coverImageId: null,
   }));
  case 'weight': {
   for (let attempt = 0; attempt < 3; attempt++) {
    const row = await readOpenGymProfile(db);
    const stored = row ? JSON.parse(row.state) : {};
    const unit = stored.unit === 'lb' ? 'lb' : 'kg';
    const state = { workouts: [], routines: [], week: {}, dayPlan: {}, bodyweight: [], lang: 'zh', ...stored, unit };
    const entries = state.bodyweight ?? [];
    const w = Math.round((unit === action.unit ? action.amount : unit === 'kg' ? action.amount / 2.2046226218 : action.amount * 2.2046226218) * 1000) / 1000;
    const entry = { d: action.date, t: createdAt, w };
    if (entries.some((value: { d: string; t: number; w: number }) => value.t === entry.t && value.d === entry.d && value.w === entry.w)) return Response.json({ ok: true });
    const response = await putState(db, { baseRev: row?.revision ?? 0, baseWid: row?.write_id, state: { ...state, bodyweight: [...entries, entry] } });
    if (response.status !== 409) return response;
   }
   return fail('另一台设备正在同步训练，请稍后重新保存。', 409);
  }
 }
}
