'use client';
import { UiText as LabelI18n } from "@/components/language";
import { confirmInterface } from '@/lib/language';
import { UiText, LocalizedControl, LanguageSwitch, useLanguage } from '@/components/language';
import UndoDelete, { useUndoDelete } from '@/components/undo-delete';
import { useSpaceData, spaceApi as api } from '@/components/use-space-data';
import DailyShareButton from '@/components/daily-share';
import MealShare from '@/components/meal-share';
import TrainingProvider from '@/components/training-provider';
import { useSpaceSession } from '@/components/space-session';
const OpenGymStudio = lazy(() => import('@/components/open-gym-studio'));
const Journal = lazy(() => import('@/components/journal'));
const Finance = lazy(() => import('@/components/finance'));
const Possessions = lazy(() => import('@/components/possessions'));
const Pets = lazy(() => import('@/components/pet-profiles'));
const Schedule = lazy(() => import('@/components/schedule'));
const Travel = lazy(() => import('@/components/travel'));
const MediaLibrary = lazy(() => import('@/components/media-library'));
import MobileCreateMenu from '@/components/mobile-create-menu';
import BlurImage from '@/components/blur-image';
import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Aperture, HeartPulse, LayoutDashboard, Utensils, Dumbbell, BookOpen, NotebookPen, Box, Wallet, Repeat, Camera, MapPinned, PawPrint, CalendarDays, ArrowUpRight, X, Upload, Copy, Check, LockKeyhole, LogOut, Download, Sparkles, ImagePlus } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { useSpaceTheme } from '@/components/space-theme';
import SpaceNavigation from '@/components/space-navigation';
import { Tabs, SubmitButton, Toggle, MotionSurface } from '@/components/motion';
import { mealPrompt, mealSchema, mealEditSchema, totals } from '@/lib/meal';
const PhotographyManager = lazy(() => import('@/components/photography-manager'));
import OverviewBoard from '@/components/overview-board';
import { parseTags } from '@/lib/photo';
import type { Meal, Food } from '@/lib/meal';
import { uploadPreview } from '@/lib/upload-preview';
import { MealAnalysis as Analysis, Nutrition, FoodRows, FavoritePicker } from '@/components/meal-analysis';
import MealDiary from '@/components/meal-diary';
import MealNavigation, { type MealTab } from '@/components/meal-navigation';
import MealStatistics from '@/components/meal-statistics';
import MealCalendar from '@/components/meal-calendar';
import FoodLibrary, { type FoodLibraryTab } from '@/components/food-library';
import MealComposer from '@/components/meal-composer';
import { deviceToday } from '@/lib/meal-diary';
import RecordEditor from '@/components/record-editor';
import type { LifeRecord } from '@/lib/record';
const sections = [ { id: 'overview', name: '总览', icon: LayoutDashboard }, { id: 'meal', name: '饮食', icon: Utensils }, { id: 'fitness', name: '健身', icon: Dumbbell }, { id: 'journal', name: '日记', icon: NotebookPen }, { id: 'library', name: '文娱', icon: BookOpen }, { id: 'possessions', name: '物品', icon: Box }, { id: 'finance', name: '记账', icon: Wallet }, { id: 'subscriptions', name: '订阅', icon: Repeat }, { id: 'travel', name: '旅行', icon: MapPinned }, { id: 'pets', name: '宠物', icon: PawPrint }, { id: 'schedule', name: '日程', icon: CalendarDays }, { id: 'photo', name: '作品', icon: Camera } ];
const names: Record<string, string> = { meal: '饮食', fitness: '健身', book: '书籍', movie: '电影', photo: '摄影' };
const today = deviceToday;
const details = (record: LifeRecord) => JSON.parse(record.detail) as { notes: string; minutes: number; category: string; tags?: string[]; energyKcal?: number; analysis?: Meal; research?: unknown; composition?: unknown };

function OverviewHeading({ title }: { title: string }) {
 const { theme } = useSpaceTheme();
 const { language } = useLanguage();
 if (theme !== 'animal-island' || language !== 'zh-CN') return <h1><UiText text={title}/></h1>;
 return <h1 className="island-overview-title" aria-label={title}>
  {Array.from(title, (character, index) => <span key={index}>{character}</span>)}
 </h1>;
}

export default function Space() {
 const { owner: siteOwner, id: spaceId } = useSpaceSession();
 const availableSections = sections.filter(item => siteOwner || item.id !== 'photo');
 const [journalDirty,setJournalDirty]=useState(false);
 const [travelDirty,setTravelDirty]=useState(false);
 const [photoDirty,setPhotoDirty]=useState(false);
 const [trainingRequest,setTrainingRequest]=useState(0),[trainingVisited,setTrainingVisited]=useState(false);
 const [section, setSection] = useState('overview'), [open, setOpen] = useState(false), [kind, setKind] = useState('meal'), [saveState, setSaveState] = useState('idle'), [message, setMessage] = useState('');
 const [title, setTitle] = useState(''), [date, setDate] = useState(today()), [status, setStatus] = useState('计划中'), [notes, setNotes] = useState(''), [minutes, setMinutes] = useState(''), [category, setCategory] = useState('日常'), [photoTags, setPhotoTags] = useState(''), [published, setPublished] = useState(false), [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState(''), [json, setJson] = useState(''), [copied, setCopied] = useState(false), [draftAnalysis, setDraftAnalysis] = useState<Meal | null>(null), [formError, setFormError] = useState('');
 const [mealTab,setMealTab]=useState<MealTab>('diary');
 const [foodLibraryTab,setFoodLibraryTab]=useState<FoodLibraryTab>('常吃食物'),[foodCreateRequest,setFoodCreateRequest]=useState(0);
 const [mealMode, setMealMode] = useState('自动分析');
 useEffect(()=>{if(section==='fitness'||trainingRequest>0)setTrainingVisited(true);},[section,trainingRequest]);
 useEffect(()=>{window.scrollTo({top:0,left:0,behavior:'instant'});},[section]);
 const autoMeal = mealMode === '自动分析';
 const [selectedFoods, setSelectedFoods] = useState<Food[]>([]);
 const [deviceReady,setDeviceReady]=useState(false), [mealReanalyze,setMealReanalyze]=useState(false);
 const [mealDate,setMealDate]=useState(today()), [mealSlot,setMealSlot]=useState<string|undefined>();
 const [mealEditor, setMealEditor] = useState<LifeRecord | null | undefined>();
 const [editing, setEditing] = useState<LifeRecord | null>(null);
 const [energyKcal, setEnergyKcal] = useState('');
 const requestId = useRef<string | null>(null), lastDeviceDay = useRef(today());
 const dialog = useRef<HTMLDialogElement>(null), copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null), saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
 const { records: allRecords, queue, favorites, loading, error, setError, refresh, refreshFavorites, forgetRecord } = useSpaceData(section, deviceReady);
 const deletions = useUndoDelete(setError);
 const records = allRecords.filter(record => !deletions.pending.some(item => item.id === record.id));
 useEffect(()=>{if(!message)return;const timer=setTimeout(()=>setMessage(''),4000);return()=>clearTimeout(timer);},[message]);
 useEffect(() => { if (open && kind === 'meal') void refreshFavorites().catch(e => setFormError((e as Error).message)); }, [open, kind, refreshFavorites]);
 useEffect(() => { setDeviceReady(true); setMealDate(today()); setDate(today()); const params=new URLSearchParams(window.location.search);const mealDay=params.get('mealDate');if(mealDay&&/^\d{4}-\d{2}-\d{2}$/.test(mealDay)&&Number.isFinite(Date.parse(mealDay))&&new Date(mealDay).toISOString().slice(0,10)===mealDay)setMealDate(mealDay);const tab=params.get('mealTab');if(tab==='calendar'||tab==='statistics'||tab==='foods')setMealTab(tab);if(params.get('foodTab')==='shared')setFoodLibraryTab('共享');let initialSection=params.get('section');
  if(initialSection==='finance'&&params.has('financeTab')){
   if(params.get('financeTab')==='subscriptions')initialSection='subscriptions';
   const url=new URL(window.location.href);
   url.searchParams.set('section',initialSection);
   url.searchParams.delete('financeTab');
   window.history.replaceState(window.history.state,'',url);
  }
  if(initialSection&&availableSections.some(item=>item.id===initialSection))setSection(initialSection); return () => { if (copyTimer.current) clearTimeout(copyTimer.current); if (saveTimer.current) clearTimeout(saveTimer.current); }; }, []);
 useEffect(() => {
  const syncDate = () => { if (document.hidden) return; const next = today(), previous = lastDeviceDay.current; setMealDate(selected => selected === previous ? next : selected); lastDeviceDay.current = next; };
  window.addEventListener('focus', syncDate); document.addEventListener('visibilitychange', syncDate); const clock = setInterval(syncDate, 60000);
  return () => { window.removeEventListener('focus', syncDate); document.removeEventListener('visibilitychange', syncDate); clearInterval(clock); };
 }, []);

 useEffect(() => { if (!file) { setPreview(''); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
 useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
 function startLegacy(next = section === 'overview' ? 'meal' : section === 'library' ? 'book' : section) { requestId.current = crypto.randomUUID(); setMealMode('自动分析'); setSelectedFoods([]); setKind(next); setTitle(''); setDate(today()); setStatus(next === 'meal' ? '已完成' : '计划中'); setNotes(''); setMinutes(''); setEnergyKcal(''); setCategory('日常'); setPhotoTags(''); setPublished(false); setFile(null); setJson(''); setDraftAnalysis(null); setFormError(''); setSaveState('idle'); setOpen(true); }
 function start(next = section === 'overview' ? 'meal' : section === 'library' ? 'book' : section) { if(next==='fitness'){changeSection('fitness');setTrainingRequest(v=>v+1);return;} if(next==='photo'){changeSection('photo');return;} if (next === 'meal') {  setMealSlot(undefined); setMealReanalyze(false); setMealEditor(null); } else startLegacy(next); }
 function changeMealTab(tab:MealTab){setMealTab(tab);const url=new URL(window.location.href);url.searchParams.set('mealTab',tab);window.history.replaceState(window.history.state,'',url);window.scrollTo({top:0,behavior:'instant'});}
 function changeSection(id: string, target?:string) {
  if(!availableSections.some(item=>item.id===id))return;
  if(id!==section&&section==='travel'&&travelDirty){if(!confirmInterface('这份旅行计划有未保存的修改，确定离开？'))return;setTravelDirty(false);}
  if(id!==section&&section==='journal'&&journalDirty&&!confirmInterface('这篇日记有尚未保存的修改，确定离开？'))return;
  if(id!==section&&section==='photo'&&photoDirty&&!confirmInterface('离开摄影管理？未保存的修改将丢失，上传会停止。'))return;
  if(id==='meal')setMealDate(today());
  requestSetting(target||'');
  setSection(id);
  const url=new URL(window.location.href);
  url.searchParams.set('section',id);
  if(id!=='overview')url.searchParams.delete('overviewTab');
  if(id!=='travel')for(const key of ['trip','visit','travelTab','footprintTrip','stop','day','newTrip','travelDraft'])url.searchParams.delete(key);
  if(id!=='journal')url.searchParams.delete('entry');
  if(id!=='schedule'&&url.searchParams.has('event')){url.searchParams.delete('event');url.searchParams.delete('date');}
  window.history.replaceState(window.history.state,'',url);
 }
 function readAnalysis() { try { const parsed = mealSchema.parse(JSON.parse(json.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))); setDraftAnalysis(parsed); if (!title) setTitle(parsed.meal_name); setFormError(''); return parsed; } catch { setDraftAnalysis(null); setFormError('结果格式不匹配：请粘贴完整 JSON，并包含热量、三大营养素、foods、confidence、assumptions 和 suggestions。'); return null; } }
 async function copyPrompt() { try { await navigator.clipboard.writeText(mealPrompt); setCopied(true); if (copyTimer.current) clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopied(false), 1800); } catch { setFormError('复制未成功，请在下方展开并手动复制指令。'); } }
 async function save(e: React.FormEvent) {
  e.preventDefault(); if (saveState === 'loading' || saveState === 'success') return; setFormError('');
  let analysis: Meal | null = null; if (kind === 'meal' && mealMode === '手动导入' && json.trim()) { analysis = readAnalysis(); if (!analysis) return; }
  if (kind === 'meal' && autoMeal && !file) { setFormError('请选择饮食照片。'); return; }
  if (kind === 'meal' && mealMode === '常吃食物') { const checked = mealEditSchema.safeParse(selectedFoods); if (!checked.success) { setFormError('请选择食物并填写完整营养，整餐总量不能超过 100000。'); return; } analysis = { meal_name: title, foods: checked.data, ...totals(checked.data), confidence: 'medium', assumptions: ['使用收藏或手动填写的营养值'], suggestions: [] }; }
  setSaveState('loading');
  try {
   let imageId = null; if (file) { const form = new FormData(); form.append('file', file); form.append('preview', await uploadPreview(file), 'preview.jpg'); imageId = (await api<{ id: string }>('/api/upload', { method: 'POST', body: form })).id; }
   if (kind === 'meal' && autoMeal) { await api('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: requestId.current ||= crypto.randomUUID(), imageId, title, date, notes }) }); } else await api('/api/records', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, title, date, status, detail: { notes, minutes: Number(minutes || 0), category, ...(kind === 'fitness' && energyKcal !== '' ? { energyKcal: Number(energyKcal) } : {}), ...(kind === 'photo' ? { tags: parseTags(photoTags) } : {}), ...(analysis ? { analysis } : {}) }, imageId, published: kind === 'photo' && published }) });
   setSaveState('success'); await refresh(); setMessage(kind === 'meal' && autoMeal ? '照片已排队，电脑分析完成后自动保存' : '记录已保存到你的私人空间'); saveTimer.current = setTimeout(() => { dialog.current?.close(); }, 1000);
  } catch (e) { setFormError((e as Error).message); setSaveState('error'); }
 }
 function remove(record: LifeRecord) { deletions.schedule(record.id, record.title, async () => { await api('/api/records/' + record.id, { method: 'DELETE' }); forgetRecord(record.id); await refresh(); }); }
 async function exportData() { const training=await import('@/lib/training-store').then(m=>m.readTraining(spaceId)).catch(()=>[]); const openGym=await api('/api/open-gym/data'); const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), openGym, records: await api<LifeRecord[]>('/api/records'), training }, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'life-studio-' + today() + '.json'; anchor.click(); URL.revokeObjectURL(url); }
 const active = availableSections.find(s => s.id === section)!;
 const financeModule=section==='finance'||section==='subscriptions';
 const compactModule=section==='journal'||section==='library'||section==='possessions'||section==='travel'||section==='pets'||section==='schedule'||financeModule;
 const actionLabel = ({ overview: '新增记录', meal: '记录饮食', fitness: '添加训练', photo: '上传作品' } as Record<string, string>)[section];
 if (!deviceReady) return <div className="empty"><UiText text="正在打开私人空间…"/></div>;
 return <TrainingProvider active={section==='overview'||section==='fitness'} onSynced={()=>{if(section!=='photo')void refresh();}}><div className="workspace space-shell" data-section={section} data-meal-tab={section === 'meal' ? mealTab : undefined}><SpaceNavigation items={availableSections} value={section} onGym={()=>setTrainingVisited(true)} onSetting={changeSection} onChange={changeSection} onExport={exportData} owner={siteOwner}/>
 {section === 'overview' && <MobileCreateMenu onCreate={start} photography={siteOwner} />}<div className="workspace-main"><main className="dashboard"><MotionSurface value={section} order={availableSections.findIndex(s => s.id === section)}>{compactModule?<h1 className="dashboard-context-title"><UiText text={active.name}/></h1>:<div className="dashboard-title">
 {section === 'overview' ? <OverviewHeading title={active.name}/> :
  <h1><UiText text={section==='meal'?mealTab==='calendar'?'日历':mealTab==='statistics'?'统计':mealTab==='foods'?'食物库':active.name:active.name}/></h1>}
 <div className="dashboard-actions">{['overview','fitness'].includes(section)&&<DailyShareButton date={today()} scope={section==='fitness'?'fitness':'both'}/>}{(section==='overview'||section==='fitness')&&<button className={'primary ' + (section === 'overview' ? 'overview-desktop-add' : '')} onClick={() => start()}><Plus size={17} /> {<UiText text={actionLabel}/>}</button>}</div>
 {section === 'overview' && <div className="island-villager-strip" role="img" aria-label={'皮耶罗、章丸丸和奥莉'}>
  <span className="island-villager-portrait"><span className="island-art island-dancer island-art--sheep">
   <span className="island-dance-part" data-part="feet-left"/>
   <span className="island-dance-part" data-part="feet-right"/>
   <span className="island-dance-part" data-part="arm-left"/>
   <span className="island-dance-part" data-part="arm-right"/>
   <span className="island-dance-part" data-part="body"/>
  </span></span>
  <span className="island-villager-portrait"><span className="island-art island-dancer island-art--octopus">
   <span className="island-dance-part" data-part="feet-left"/>
   <span className="island-dance-part" data-part="feet-right"/>
   <span className="island-dance-part" data-part="arm-left"/>
   <span className="island-dance-part" data-part="arm-right"/>
   <span className="island-dance-part" data-part="body"/>
  </span></span>
  <span className="island-villager-portrait"><span className="island-art island-dancer island-art--cat">
   <span className="island-dance-part" data-part="feet-left"/>
   <span className="island-dance-part" data-part="feet-right"/>
   <span className="island-dance-part" data-part="arm-left"/>
   <span className="island-dance-part" data-part="arm-right"/>
   <span className="island-dance-part" data-part="body"/>
  </span></span>
 </div>}</div>}
 {section!=='journal' && section!=='possessions' && section!=='travel' && !financeModule && error && <div role="alert" className="alert">{<UiText text={error}/>}<button onClick={() => void refresh()}><UiText text="重试"/></button></div>}{message && <div className="toast" role="status"><Check size={16} />{<UiText text={message}/>}</div>}
 <UndoDelete pending={deletions.pending} undo={deletions.undo}/>
 {section === 'journal' && <Suspense fallback={<p role='status'><LabelI18n text={"正在打开日记…"}/></p>}><Journal onDirty={setJournalDirty}/></Suspense>}
 {section === 'photo' && <Suspense fallback={<p role="status"><UiText text="正在加载摄影专辑…"/></p>}><PhotographyManager embedded onDirtyChange={setPhotoDirty}/></Suspense>}
 {section === 'meal' && mealTab==='diary' && <MealDiary shareAction={<MealShare date={mealDate} records={records} loading={loading}/>} records={records} queue={queue} loading={loading} date={mealDate} onDate={setMealDate} onAdd={name=>{setMealSlot(name);setMealReanalyze(false);setMealEditor(null);}} onEdit={r=>{setMealReanalyze(false);setMealEditor(r);}} onReanalyze={r=>{setMealReanalyze(true);setMealEditor(r);}} onRefresh={refresh} onRemove={r=>void remove(r)}/>}
 {section==='meal'&&mealTab==='calendar'&&<MealCalendar records={records} date={mealDate} loading={loading} onDate={setMealDate} onOpen={()=>changeMealTab('diary')}/>}
 {section==='meal'&&mealTab==='statistics'&&<MealStatistics records={records} date={mealDate} loading={loading}/>}
 {section==='meal'&&mealTab==='foods'&&<FoodLibrary embedded createRequest={foodCreateRequest} activeTab={foodLibraryTab} onTabChange={setFoodLibraryTab}/>}
 {section === 'overview' && <OverviewBoard records={records.filter(record=>record.kind!=='study')} date={today()} loading={loading} onOpen={changeSection} />}
 {trainingVisited&&<Suspense fallback={section==='fitness'?<p role="status"><UiText text="正在加载训练…"/></p>:null}><OpenGymStudio visible={section==='fitness'} createRequest={trainingRequest} onSynced={()=>{void refresh();}}/></Suspense>}{section==='fitness'&&records.some(r=>r.kind==='fitness'&&!JSON.parse(r.detail).training&&!JSON.parse(r.detail).openGym)&&<details className="training-legacy"><summary><UiText text="旧训练记录"/></summary>{records.filter(r=>r.kind==='fitness'&&!JSON.parse(r.detail).training&&!JSON.parse(r.detail).openGym).map(r=><article className="training-choice" key={r.id}><b>{r.title}</b><small>{r.date} · {<UiText text={r.status}/>}</small><p>{details(r).notes}</p><button className="quiet" onClick={()=>setEditing(r)}><UiText text="编辑记录"/></button></article>)}</details>}
 {financeModule && <Suspense fallback={<p role="status"><LabelI18n text={"正在打开"}/>{active.name}…</p>}><Finance key={section} view={section==='finance'?'ledger':'subscriptions'}/></Suspense>}
 {section === 'pets' && <Suspense fallback={<p role="status"><LabelI18n text={"正在打开宠物档案…"}/></p>}><Pets/></Suspense>}
 {section === 'schedule' && <Suspense fallback={<p role="status"><LabelI18n text={"正在打开日程…"}/></p>}><Schedule/></Suspense>}
 {section === 'travel' && <Suspense fallback={<p role='status'><LabelI18n text={"正在打开旅行…"}/></p>}><Travel onDirty={setTravelDirty}/></Suspense>}
 {section === 'possessions' && <Suspense fallback={<p role='status'><LabelI18n text={"正在打开物品…"}/></p>}><Possessions/></Suspense>}
 {section === 'library' && <Suspense fallback={<p role="status"><LabelI18n text={"正在打开文娱…"}/></p>}><MediaLibrary records={records} loading={loading} onSaved={()=>void refresh()} onRemove={remove}/></Suspense>}
 </MotionSurface></main></div>
 <div id="private-module-navigation"/>
 {section==='meal'&&<MealNavigation value={mealTab} onChange={changeMealTab} addLabel={mealTab==='foods'?foodLibraryTab==='共享'?'共享库新增':foodLibraryTab==='常吃套餐'?'新建套餐':'新建食物':'记录饮食'} onAdd={()=>{if(mealTab==='foods')setFoodCreateRequest(value=>value+1);else start('meal');}}/>}
 {mealEditor !== undefined && <MealComposer key={mealEditor?.id || 'new'} record={mealEditor || undefined} initialDate={mealDate} initialMeal={mealSlot} reanalyze={mealReanalyze} compositionReady={!!queue.compositionReady && !!queue.nutritionEstimatesReady} pending={!!mealEditor && queue.jobs.some(job => job.id === mealEditor.id && ['queued','processing'].includes(job.state))} onClose={() => {setMealEditor(undefined);}} onSaved={()=>refresh(true)} onLegacy={() => { setMealEditor(undefined); startLegacy('meal'); }} />}
 {editing && <RecordEditor key={editing.id} record={editing} pending={queue.jobs.some(job => job.id === editing.id && ['queued', 'processing'].includes(job.state))} onClose={() => setEditing(null)} onSaved={async () => { await refresh(true); setMessage('修改已保存'); }} />}
 <dialog ref={dialog} className="entry-dialog" onCancel={e => { if (saveState === 'loading') e.preventDefault(); }} onClose={() => setOpen(false)} onClick={e => { if (e.target === e.currentTarget && saveState !== 'loading') dialog.current?.close(); }}><form onSubmit={save}><header><div><h2 tabIndex={-1} ref={node => { node?.setAttribute('autofocus', ''); }}>{<UiText text={kind === 'photo' ? '上传作品' : '新增' + names[kind] + '记录'}/>}</h2></div><LocalizedControl as="button" type="button" className="icon-button" aria-label="关闭面板" disabled={saveState === 'loading'} onClick={() => dialog.current?.close()}><X size={20} /></LocalizedControl></header><div className="form-content"><fieldset disabled={saveState === 'loading' || saveState === 'success'}><label><UiText text="记录类型"/><select value={kind} onChange={e => { setKind(e.target.value); setPublished(false); }}>{Object.entries(names).filter(([id]) => id !== 'photo' && (id !== 'meal' || kind === 'meal')).map(([id, name]) => <option key={id} value={id}>{<UiText text={name}/>}</option>)}</select></label>{((kind === 'meal' && mealMode !== '常吃食物') || kind === 'photo') && <label className={'upload-zone ' + (preview ? 'has-preview' : '')}>{preview ? <LocalizedControl as={BlurImage} src={preview} alt="所选图片预览" /> : <ImagePlus size={27} strokeWidth={1.3} />}<b>{<UiText text={file ? file.name : kind === 'meal' ? '选择这一餐的照片' : '上传摄影作品'}/>}</b><span><UiText text="JPG / PNG / WebP · 最大 20 MB · 自动压缩"/></span><input type="file" accept="image/jpeg,image/png,image/webp" required={kind === 'photo' || (kind === 'meal' && autoMeal)} onChange={e => { const next = e.target.files?.[0]; if (next && next.size > 20 * 1024 * 1024) { setFormError('图片请小于 20 MB。'); e.target.value = ''; return; } setFile(next || null); setFormError(''); }} /></label>}
 {kind === 'meal' && <label><UiText text="食材与份量补充（选填）"/><LocalizedControl as="textarea" value={notes} onChange={e => setNotes(e.target.value)} rows={3} maxLength={10000} placeholder="例如：熟米饭 150g、鸡胸肉生重 200g、食用油 5g；只吃了整盘的一半。" /><small><UiText text="填写食材、克数、做法或实际食用量，AI 会优先参考。"/></small></label>}{kind === 'meal' && <div className="analysis-mode"><Tabs items={['自动分析', '手动导入']} value={mealMode} onChange={setMealMode} />{autoMeal && <p><UiText text="上传照片后自动分析并保存，电脑离线时排队等待；照片发送至 OpenAI 分析。"/></p>}</div>}{kind === 'meal' && mealMode === '手动导入' && <section className="analysis-workflow"><h3><Sparkles size={16} /> <UiText text="手动导入分析"/></h3><p><UiText text="复制分析指令，在 ChatGPT 中粘贴并附上同一张照片。完成后把 JSON 结果粘贴回来。"/></p><div className="inline-actions"><button type="button" className="secondary" onClick={() => void copyPrompt()}>{copied ? <Check size={14} /> : <Copy size={14} />}{<UiText text={copied ? '已复制指令' : '复制分析指令'}/>}</button><a href="https://chatgpt.com/" target="_blank" rel="noreferrer"><UiText text="打开 ChatGPT"/><ArrowUpRight size={15} /></a></div><details><summary><UiText text="查看完整指令"/></summary><pre>{mealPrompt}</pre></details><label><UiText text="粘贴分析结果"/><LocalizedControl as="textarea" className="json-input" value={json} placeholder='{"meal_name": "午餐", ...}' onChange={e => { setJson(e.target.value); setDraftAnalysis(null); }} rows={5} /></label><button type="button" className="quiet" onClick={readAnalysis}><Upload size={14} /> <UiText text="校验并预览"/></button>{draftAnalysis && <Analysis meal={draftAnalysis} />}</section>}
 <>{kind === 'meal' && mealMode === '常吃食物' && <section className="meal-composer"><FavoritePicker favorites={favorites} onFavorites={refreshFavorites} onAdd={food => { if (selectedFoods.length < 30) setSelectedFoods([...selectedFoods, food]); }}/>{selectedFoods.length > 0 && <><Nutrition meal={totals(selectedFoods)}/></>}<small><UiText text="修改份量会按比例换算营养，也可直接调整各项数值。"/></small><FoodRows scalePortions foods={selectedFoods} onChange={setSelectedFoods} favorites={favorites} onFavorites={refreshFavorites}/></section>}</><label><UiText text="标题"/><LocalizedControl as="input" value={title} onChange={e => setTitle(e.target.value)} required maxLength={200} placeholder={kind === 'meal' ? '例如：今日午餐' : kind === 'photo' ? '作品名称' : '记录名称'} /></label><div className="form-row"><label><UiText text="日期"/><input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label><label><UiText text="状态"/><select value={kind === 'meal' && autoMeal ? '进行中' : status} disabled={kind === 'meal' && autoMeal} onChange={e => setStatus(e.target.value)}><option value="计划中"><UiText text="计划中"/></option><option value="进行中"><UiText text="进行中"/></option><option value="已完成"><UiText text="已完成"/></option></select></label></div>{kind === 'fitness' && <label><UiText text="时长（分钟）"/><input type="number" min="0" max="100000" step="1" value={minutes} onChange={e => setMinutes(e.target.value)} placeholder="0" /></label>}{kind === 'fitness' && <label><UiText text="运动消耗（kcal，选填）"/><LocalizedControl as="input" type="number" inputMode="decimal" min="0" max="100000" step="any" value={energyKcal} onChange={e => setEnergyKcal(e.target.value)} placeholder="填写手表或运动 App 的数值" /><small><UiText text="留空表示未记录，不会按时长猜测消耗。"/></small></label>}{kind === 'photo' && <><label><UiText text="作品分类"/><select value={category} onChange={e => setCategory(e.target.value)}><option value="日常"><UiText text="日常"/></option><option value="自然"><UiText text="自然"/></option><option value="城市"><UiText text="城市"/></option><option value="人像"><UiText text="人像"/></option><option value="旅行"><UiText text="旅行"/></option></select></label><label><UiText text="标签"/><LocalizedControl as="input" value={photoTags} onChange={e => setPhotoTags(e.target.value)} placeholder="例如：花卉，阳光，春天" maxLength={400} /><small><UiText text="用逗号分隔，最多 12 个"/></small></label><div className="publish-row"><div><b><UiText text="公开展示这张作品"/></b><small><UiText text="打开后，访客可以在摄影主页看到它。"/></small></div><Toggle checked={published} onChange={() => setPublished(!published)} /></div></>}{kind !== 'meal' && <label><UiText text="笔记 / 计划"/><LocalizedControl as="textarea" value={notes} onChange={e => setNotes(e.target.value)} rows={3} maxLength={10000} placeholder={kind === 'fitness' ? '记录动作、组数、重量与训练安排…' : '留下一点想法…'} /></label>}</fieldset>{formError && <p className="form-error" role="alert">{<UiText text={formError}/>}</p>}</div><div className="form-footer"><span><LockKeyhole size={12} />{<UiText text={kind === 'photo' && published ? '这张作品将公开展示' : '仅你自己可见'}/>}</span><LocalizedControl as={SubmitButton} state={saveState} label={kind === 'meal' && autoMeal ? '提交自动分析' : '保存记录'} /></div></form></dialog>
 </div></TrainingProvider>;
}

import {requestSetting} from "@/components/settings-target";
