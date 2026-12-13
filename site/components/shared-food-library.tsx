'use client';

import { LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, ChevronRight, Copy, FolderInput, Pencil, Search, Trash2, Users } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { LocalizedControl, UiText } from './language';
import { FoodBasis, FoodCover, FoodSheet, FoodThumbnail, foodApi } from './food-ui';
import FoodEditor from './food-editor';
import { PresetEditor } from './meal-presets';
import { prepareSharedCover } from './shared-food-cover';
import { Tabs } from './motion';
import { confirmInterface } from '@/lib/language';
import { sharedCoverUrl, sharedFoodApi, type SharedFoodCatalog, type SharedFoodGroup } from '@/lib/shared-food';
import type { MealPreset } from '@/lib/food-editing';
import type { LibraryFood } from '@/lib/meal-composition';

type Sheet = 'create' | 'join' | 'copy' | 'add' | 'food' | 'preset' | 'members';
type EditItem =
 | { kind: 'food'; item: SharedFoodCatalog['foods'][number] }
 | { kind: 'preset'; item: SharedFoodCatalog['presets'][number] };
type CopyChoice = { id: string; name: string; kind: 'food' | 'preset'; coverId?: string | null };
const catalogTabs = ['共享食物', '共享套餐'];
const groupStatus = {
 owner: '我创建的', member: '已加入', pending: '等待库主审批', rejected: '申请未通过', removed: '访问已移除',
};

export function sharedLibraryCommand(question:string) {
 if (/不要|不用|别改|取消|如果|假如|怎么|如何|吗|[?？]/.test(question)) return;
 const shared=/共享(?:食物)?库|共享食物|共享套餐|家庭库/.test(question);
 if (/邀请码/.test(question)&&/换新|更换|换个|重置|刷新|更新|重新生成/.test(question)) return {action:'rotate'} as const;
 if (!/同意|批准|拒绝|审批|成员/.test(question)&&/加入|申请/.test(question)&&(shared||/邀请码/.test(question))) return {action:'join',value:question.match(/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}/i)?.[0]} as const;
 if (!shared) return;
 if (/(新建|创建|建一个|建个).{0,20}共享(?:食物)?库/.test(question)) return {action:'create',value:question.match(/[「“《]([^」”》]+)[」”》]/)?.[1]??question.match(/(?:名叫|叫做|名为|叫)\s*([^。！]+)$/)?.[1]} as const;
 if (/改成|改为|改到|改名为|更名为|调整为|更正为/.test(question)&&!/更新共享版|复制到/.test(question)) return {action:'draft',question} as const;
 if (/编辑|更正|改成|修改|改为|改到|调整/.test(question)&&!/更新共享版|复制到/.test(question)) return {action:/套餐/.test(question)?'preset':'food'} as const;
}
type SharedCommand=NonNullable<ReturnType<typeof sharedLibraryCommand>>;
export default function SharedFoodLibrary({ createRequest, hasAddNavigation = false, command }: { command?:SharedCommand; createRequest: number; hasAddNavigation?: boolean }) {
 const [groups, setGroups] = useState<SharedFoodGroup[]>([]);
 const [selected, setSelected] = useState<string | null>(null);
 const [catalog, setCatalog] = useState<SharedFoodCatalog | null>(null);
 const [tab, setTab] = useState(catalogTabs[0]);
 const [sheet, setSheet] = useState<Sheet | null>(command?.action==='join'||command?.action==='create'?command.action:null);
 const [value, setValue] = useState(command && 'value' in command ? command.value??'' : '');
 const [choices, setChoices] = useState<CopyChoice[]>([]);
 const [choice, setChoice] = useState<CopyChoice | null>(null);
 const [editing, setEditing] = useState<EditItem | null>(null);
 const [loading, setLoading] = useState(true);
 const [copyLoading, setCopyLoading] = useState(false);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const [sheetError, setSheetError] = useState('');
 const [notice, setNotice] = useState('');
 const active = useRef<string | null>(null);
 const generation = useRef(0);
 const seenCreate = useRef(createRequest);
 const createId = useRef('');
 if(command?.action==='create'&&!createId.current)createId.current=crypto.randomUUID();
 const createItemId = useRef('');
 const operation = useRef(false);

 async function refresh(id: string | null, strict = false) {
  const token = ++generation.current;
  setLoading(true);
  try {
   if (id) {
    const data = await foodApi<SharedFoodCatalog>(sharedFoodApi + '?library=' + id);
    if (token === generation.current) setCatalog(data);
   } else {
    const data = await foodApi<SharedFoodGroup[]>(sharedFoodApi);
    if (token === generation.current) setGroups(data);
   }
  } catch (e) {
   if (token === generation.current) setError((e as Error).message);
   if (strict) throw e;
  } finally {
   if (token === generation.current) setLoading(false);
  }
 }

 useEffect(() => {
  void refresh(null);
  return () => { generation.current++; };
 }, []);

 function show(id: string | null) {
  active.current = id;
  setSelected(id);
  setCatalog(null);
  setTab(catalogTabs[command?.action==='preset'?1:0]);
  if(id&&command?.action==='rotate') setSheet('members');
  setError('');
  void refresh(id);
 }

 function open(next: Sheet) {
  if (operation.current) return;
  if (next === 'create') createId.current = crypto.randomUUID();
  if (next === 'food') createItemId.current = crypto.randomUUID();
  setValue('');
  setSheetError('');
  setChoice(null);
  setEditing(null);
  setSheet(next);
 }

 useEffect(() => {
  if (seenCreate.current === createRequest) return;
  seenCreate.current = createRequest;
  open(selected ? 'add' : 'create');
 }, [createRequest, selected]);

 useEffect(() => {
  if (sheet !== 'copy') return;
  let live = true;
  setCopyLoading(true);
  setChoices([]);
  Promise.all([
   foodApi<LibraryFood[]>('/api/foods?format=units'),
   foodApi<MealPreset[]>('/api/meal-presets'),
  ]).then(([foods, presets]) => {
   if (!live) return;
   const available: CopyChoice[] = [
    ...foods.map(({ id, food }) => ({ id, name: food.name, coverId: food.coverImageId, kind: 'food' as const })),
    ...presets.map(({ id, name, entries }) => ({ id, name, coverId: entries.find(entry => entry.food.coverImageId)?.food.coverImageId, kind: 'preset' as const })),
   ];
   setChoices(available);
  }).catch(e => { if (live) setSheetError(e.message); })
   .finally(() => { if (live) setCopyLoading(false); });
  return () => { live = false; };
 }, [sheet]);

 async function perform(run: () => Promise<void>, insideSheet = false) {
  if (operation.current) return;
  operation.current = true;
  setBusy(true);
  setError('');
  setSheetError('');
  setNotice('');
  try { await run(); }
  catch (e) { (insideSheet ? setSheetError : setError)((e as Error).message); }
  finally { operation.current = false; setBusy(false); }
 }

 function submit(event: FormEvent) {
  event.preventDefault();
  void perform(async () => {
   if (sheet === 'create') {
    const result = await foodApi<{ id: string }>(sharedFoodApi, { action: 'create', id: createId.current, name: value });
    setSheet(null);
    setNotice('共享库已创建。');
    show(result.id);
   } else if (sheet === 'join') {
    const result = await foodApi<{ id: string; status: string }>(sharedFoodApi, { action: 'apply', code: value.trim() });
    setSheet(null);
    if (result.status === 'pending') {
     setNotice('申请已提交，等待库主审批。');
     show(null);
    } else show(result.id);
   } else if (sheet === 'copy' && selected && visibleChoice) {
    let cover: string | undefined;
    if (visibleChoice.coverId) {
     try {
      const image = await fetch('/api/images/' + visibleChoice.coverId + '?width=320');
      const mime = image.headers.get('content-type') ?? '';
      if (image.ok && mime.startsWith('image/')) cover = await prepareSharedCover(new File([await image.blob()], 'cover', { type: mime }));
     } catch { /* A missing legacy cover does not prevent import of the item. */ }
    }
    await foodApi(sharedFoodApi, { action: 'copy', id: selected, kind: visibleChoice.kind, personalId: visibleChoice.id, cover });
    setSheet(null);
    setTab(catalogTabs[visibleChoice.kind === 'preset' ? 1 : 0]);
    setNotice(visibleChoice.coverId && !cover ? '已导入条目，可稍后补加封面。' : '已导入共享库。');
    await refresh(selected);

   }
  }, true);
 }

 function update(command: object, message: string) {
  void perform(async () => {
   await foodApi(sharedFoodApi, command);
   setNotice(message);
   await refresh(active.current);
  });
 }

 const filteredChoices = choices.filter(item => item.name.normalize('NFKC').toLowerCase().includes(value.trim().normalize('NFKC').toLowerCase()));
 const visibleChoice = filteredChoices.find(item => item.id === choice?.id && item.kind === choice.kind);
 const sheetTitle = sheet === 'create' ? '创建共享库' : sheet === 'join' ? '申请加入' : '从个人库导入';
 const presetTab = tab === catalogTabs[1];
 const editFood = editing?.kind === 'food' ? editing.item : null;
 const editPreset = editing?.kind === 'preset' ? editing.item : null;
 function itemActions(target: EditItem, name: string, message: string) {
  const item = target.item;
  return <div className="food-library-actions">
   <LocalizedControl as="button" type="button" className="icon-button" aria-label={'编辑 ' + name} disabled={busy}
    onClick={() => { open(target.kind); setEditing(target); }}><Pencil size={16}/></LocalizedControl>
   <LocalizedControl as="button" type="button" className="icon-button food-library-delete" aria-label="移除" disabled={busy}
    onClick={() => { if (confirmInterface(message)) update({ action: 'remove-item', id: selected, itemId: item.id, expected: item.revision }, '已移除'); }}>
    <Trash2 size={16}/>
   </LocalizedControl>
  </div>;
 }
 return <ControlI18n as="section" className="shared-food-library" aria-label="共享食物库">
  {selected ? <div className="shared-food-heading">
   <button type="button" className="quiet" disabled={busy} onClick={() => { setNotice(''); show(null); }}><ArrowLeft size={16} /><UiText text="全部共享库"/></button>
  </div> : <div className="shared-food-heading">
   <button type="button" className="primary" onClick={() => open('join')}><UiText text="申请加入"/></button>
   {!hasAddNavigation && <button type="button" className="secondary" onClick={() => open('create')}><Plus size={16}/><UiText text="创建共享库"/></button>}
   {groups.some(group => group.role === 'pending') && <button type="button" className="quiet" disabled={loading} onClick={() => { setNotice(''); setError(''); void refresh(null); }}><UiText text="刷新申请状态"/></button>}
  </div>}
  {notice && sheet !== 'members' && <p role="status" className="food-notice"><UiText text={notice}/></p>}
  {error && sheet !== 'members' && <p role="alert" className="alert"><UiText text={error}/><button type="button" disabled={busy} onClick={() => { setError(''); void refresh(selected); }}><UiText text="重试"/></button></p>}
  {loading && !catalog && <p className="muted" role="status"><UiText text="正在加载共享库…"/></p>}
  {!selected && <div className="shared-food-list">
   {groups.filter(group=>command?.action!=='rotate'||group.role==='owner').map(group => {
    const text = <><Users size={18} aria-hidden="true"/><span className="food-card-copy"><b>{group.name}</b><small><UiText text={groupStatus[group.role]}/>{group.pending > 0 && <> · {group.pending} <UiText text="条待审批"/></>}</small></span></>;
    return group.role === 'owner' || group.role === 'member'
     ? <button type="button" className="shared-food-row" key={group.id} onClick={() => { setNotice(''); show(group.id); }}>{text}<ChevronRight size={16} aria-hidden="true"/></button>
     : <div className="shared-food-row" key={group.id}>{text}</div>;
   })}
   {!groups.length && !loading && !error && <p className="empty"><UiText text="创建共享库，或用邀请码申请加入。"/></p>}
  </div>}
  {catalog && <>
   <div className="shared-food-title">
    <h2>{catalog.group.name}</h2>
    {catalog.inviteCode && <button type="button" className="secondary shared-food-member-button" onClick={() => { setError(''); setNotice(''); open('members'); }}>
     <Users size={16} aria-hidden="true"/><UiText text="邀请与成员"/>{catalog.group.pending > 0 && <span className="shared-food-count">{catalog.group.pending}</span>}
    </button>}
   </div>
   <Tabs items={catalogTabs} value={tab} onChange={setTab}/>
   {!hasAddNavigation && <div className="shared-food-heading">
    <button type="button" className="primary" disabled={busy} onClick={() => open(presetTab ? 'preset' : 'food')}><Plus size={16}/><UiText text={presetTab ? '新建套餐' : '新建食物'}/></button>
    <button type="button" className="secondary" disabled={busy} onClick={() => open('copy')}><FolderInput size={16}/><UiText text="从个人库导入"/></button>
   </div>}
   <div className="food-library-grid shared-food-grid" aria-label={tab}>
    {presetTab ? catalog.presets.map(item => <article className="food-library-card" key={item.id}>
     <FoodThumbnail src={sharedCoverUrl(catalog.group.id, item)}/>
     <div className="food-card-copy"><h2>{item.name}</h2><small>{item.entries.map(entry => entry.food.name).join('、')}</small></div>
     {item.removable && itemActions({ kind: 'preset', item }, item.name, '从共享库移除这个套餐？')}
    </article>) : catalog.foods.map(item => <article className="food-library-card" key={item.id}>
     <FoodCover food={item.food} src={sharedCoverUrl(catalog.group.id, item)}/>
     <div className="food-card-copy"><h2>{item.food.name}</h2><FoodBasis food={item.food} showMacros/></div>
     {item.removable && itemActions({ kind: 'food', item }, item.food.name, '从共享库移除这项食物？')}
    </article>)}
   </div>
   {!(presetTab ? catalog.presets : catalog.foods).length && <p className="empty"><UiText text={presetTab ? '这个共享库还没有套餐。' : '这个共享库还没有食物。'}/></p>}
  </>}
  {sheet === 'members' && catalog?.inviteCode && <LocalizedControl as={FoodSheet} title="邀请与成员" className="shared-food-sheet" busy={busy} onClose={() => setSheet(null)}>
   <div className="form-content shared-food-members">
    {notice && <p role="status" className="food-notice"><UiText text={notice}/></p>}
    {error && <p role="alert" className="form-error"><UiText text={error}/></p>}
    <div className="shared-food-invite">
     <label><UiText text="邀请码"/><input readOnly value={catalog.inviteCode} onFocus={e => e.currentTarget.select()}/></label>
     <LocalizedControl as="button" type="button" className="secondary" disabled={busy} aria-label="复制邀请码" onClick={async () => {
      try { await navigator.clipboard.writeText(catalog.inviteCode!); setNotice('邀请码已复制。'); }
      catch { setNotice('可选中邀请码手动复制。'); }
     }}><Copy size={15}/><UiText text="复制"/></LocalizedControl>
     <button type="button" className="quiet" disabled={busy} onClick={() => {
      if (confirmInterface('换新邀请码？旧码将失效，已加入的成员可以继续使用。')) update({ action: 'rotate', id: selected, expected: catalog.inviteCode }, '邀请码已更新。');
     }}><UiText text="换新邀请码"/></button>
    </div>
    {catalog.members.map(member => <div className="shared-food-row" key={member.requestId}>
     <span className="food-card-copy"><b>{member.email}</b><small><UiText text={member.status === 'pending' ? '待审批' : '已加入'}/></small></span>
     {member.status === 'pending' ? <div className="shared-food-row-actions">
      <button type="button" className="quiet" disabled={busy} onClick={() => update({ action: 'review', id: selected, requestId: member.requestId, status: 'rejected' }, '已拒绝申请。')}><UiText text="拒绝"/></button>
      <button type="button" className="primary" disabled={busy} onClick={() => update({ action: 'review', id: selected, requestId: member.requestId, status: 'approved' }, '已同意加入。')}><UiText text="同意加入"/></button>
     </div> : <button type="button" className="quiet danger" disabled={busy} onClick={() => {
      if (confirmInterface('移除该成员的共享库访问权限？')) update({ action: 'review', id: selected, requestId: member.requestId, status: 'removed' }, '已移除成员。');
     }}><UiText text="移除"/></button>}
    </div>)}
   </div>
  </LocalizedControl>}
  {sheet === 'add' && <LocalizedControl as={FoodSheet} title="共享库新增" className="shared-food-sheet" onClose={() => setSheet(null)}>
   <div className="form-content shared-food-form">
    <button type="button" className="shared-food-row" disabled={!catalog} onClick={() => open('food')}><Plus size={17}/><UiText text="新建食物"/></button>
    <button type="button" className="shared-food-row" disabled={!catalog} onClick={() => open('preset')}><Plus size={17}/><UiText text="新建套餐"/></button>
    <button type="button" className="shared-food-row" disabled={!catalog} onClick={() => open('copy')}><FolderInput size={17}/><UiText text="从个人库导入"/></button>
   </div>
  </LocalizedControl>}
  {sheet === 'food' && selected && <FoodEditor key={editFood?.id ?? 'new'} item={editFood}
   sharedCover={editFood ? sharedCoverUrl(selected, editFood) : undefined} onClose={() => setSheet(null)}
   onSaved={async () => { setTab(catalogTabs[0]); await refresh(selected, true); }}
   onSaveShared={(food, cover) => foodApi(sharedFoodApi, editFood
    ? { action: 'edit-food', id: selected, itemId: editFood.id, expected: editFood.revision, food, cover }
    : { action: 'add-food', id: selected, itemId: createItemId.current, food, cover: cover ?? undefined })}/>}
  {sheet === 'preset' && selected && catalog && <PresetEditor key={editPreset?.id ?? 'new'} item={editPreset}
   onClose={() => setSheet(null)} onSaved={async () => { setTab(catalogTabs[1]); await refresh(selected, true); }}
   sharedSource={{ foods: catalog.foods, initialCover: editPreset ? sharedCoverUrl(selected, editPreset) : undefined,
    coverUrl: id => { const item = catalog.foods.find(food => food.id === id); return item && sharedCoverUrl(selected, item); },
    save: (itemId, preset, cover) => foodApi(sharedFoodApi, editPreset
     ? { action: 'edit-preset', id: selected, itemId, expected: editPreset.revision, preset, cover }
     : { action: 'add-preset', id: selected, itemId, preset, cover: cover ?? undefined }) }}/>}
  {(sheet === 'create' || sheet === 'join' || sheet === 'copy') && <LocalizedControl as={FoodSheet} title={sheetTitle} className="shared-food-sheet" busy={busy} onClose={() => setSheet(null)}>
   <form onSubmit={submit}>
    <div className="form-content shared-food-form">
     {sheet === 'copy' ? <>
      <label className="record-search shared-food-search">
       <Search size={17} aria-hidden="true"/>
       <LocalizedControl as="input" type="search" aria-label="搜索个人食物或套餐" placeholder="搜索个人食物或套餐" maxLength={100}
        disabled={busy} value={value} onChange={event => setValue(event.target.value)} autoComplete="off"/>
      </label>
      <div className="shared-food-results">
       {copyLoading && <p role="status" className="muted"><UiText text="正在加载食物和套餐…"/></p>}
       {!copyLoading && !filteredChoices.length && !sheetError && <p role="status" className="muted"><UiText text="没有找到可导入的食物或套餐。"/></p>}
       {filteredChoices.map(item => <button type="button" className="shared-food-row" key={item.kind + item.id} aria-pressed={visibleChoice === item} disabled={busy} onClick={() => setChoice(item)}>
        <span className="food-card-copy"><b>{item.name}</b><small><UiText text={item.kind === 'food' ? '食物' : '套餐'}/>{item.coverId && <> · <UiText text="含封面"/></>}</small></span>
        {visibleChoice === item && <Check size={17} aria-hidden="true"/>}
       </button>)}
      </div>
     </> : <label><UiText text={sheet === 'create' ? '食物库名称' : '邀请码'}/>
      <LocalizedControl as="input" required maxLength={sheet === 'join' ? 36 : 60}
       disabled={busy} value={value} onChange={event => setValue(event.target.value)} autoComplete="off" spellCheck={sheet !== 'join'}/>
     </label>}
     {sheetError && <p role="alert" className="form-error"><UiText text={sheetError}/></p>}
    </div>
    <div className="form-footer"><button type="submit" className="primary" disabled={busy || (sheet === 'copy' ? !visibleChoice : !value.trim())}><UiText text={busy ? '正在提交…' : sheet === 'copy' ? '导入共享库' : sheet === 'join' ? '提交申请' : '创建共享库'}/></button></div>
   </form>
  </LocalizedControl>}
 </ControlI18n>;
}
