'use client';
import Link from 'next/link';
import { confirmInterface } from '@/lib/language';
import { LanguageSwitch, UiText } from '@/components/language';
import { useEffect, useState } from 'react';
import { ArrowLeft, Download, RefreshCw, HardDrive } from 'lucide-react';
type State = { configured: boolean; online: boolean; config: { origin: string | null; enabled: number; archive_enabled: number; free_bytes: number | null; auto_release_enabled?:number;auto_release_last_run?:string|null;auto_release_last_released?:number;auto_release_last_error?:string|null } | null; totals: { total: number; archived: number; displays: number; released: number }; files: { id: string; original_bytes: number | null; display_bytes: number | null; archived_at: string | null; cloud_original: number;release_state?:string|null }[] };
const bytes = (n: number | null) => n == null ? '待核实' : n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : (n / 1e3).toFixed(0) + ' KB';
export default function StoragePanel() {
 const [autoRelease,setAutoRelease]=useState(false),[backupConfirmed,setBackupConfirmed]=useState(false);
 const [state, setState] = useState<State | null>(null), [origin, setOrigin] = useState(''), [enabled, setEnabled] = useState(false), [archive, setArchive] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
 async function request(path: string, options?: RequestInit) {
  const r = await fetch(path, { cache: 'no-store', ...options }); if (!r.ok) { const b = await r.json() as { error?: string }; throw new Error(b.error || '操作失败'); } return r;
 }
 async function refresh() {
  try { const data = await (await request('/api/photo-storage/config')).json() as State; setState(data); setOrigin(data.config?.origin ?? ''); setEnabled(!!data.config?.enabled); setArchive(!!data.config?.archive_enabled);setAutoRelease(!!data.config?.auto_release_enabled);setBackupConfirmed(false); setError(''); } catch (e) { setError((e as Error).message); }
 }
 useEffect(() => { void refresh(); }, []);
 async function pair() {
  setBusy(true); setError('');
  try {
   const response = await request('/api/photo-storage/config', { method: 'POST' }); const blob = await response.blob();
   const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'photo-storage-pairing.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
   setMessage('配对文件含私密凭据，请只放到你的小服务器。'); await refresh();
  } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
 }
 async function save(e: React.FormEvent) {
  e.preventDefault(); setBusy(true); setError('');
  try { await request('/api/photo-storage/config', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ origin: origin.trim() || null, enabled, archive_enabled: archive, auto_release_enabled:autoRelease, ...(autoRelease&&backupConfirmed?{backup_confirmed:true}:{}) }) }); setMessage('设置已保存'); await refresh(); }
  catch (e) { setError((e as Error).message); } finally { setBusy(false); }
 }
 async function release(id: string) {
  if (!confirmInterface('确认已有独立原图备份，并释放这张照片在云端的原图？云端展示图和小服务器原图会保留，此操作不能在网站撤销。')) return;
  setBusy(true); setError('');
  try { await request('/api/photo-storage/release', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, backup_confirmed: true }) }); setMessage('云端原图已释放'); await refresh(); }
  catch (e) { setError((e as Error).message); } finally { setBusy(false); }
 }
 return <main className="health-page"><header className="health-header"><LanguageSwitch/><Link href="/space"><ArrowLeft size={17} /><UiText text="个人空间"/></Link><Link href="/space/health"><UiText text="健康数据"/></Link></header><div className="health-title"><div><HardDrive size={24} /><h1><UiText text="照片存储"/></h1></div><button onClick={() => void refresh()}><RefreshCw size={16} /><UiText text="刷新"/></button></div>
  {error && <p className="alert" role="alert">{<UiText text={error}/>}</p>}<p role="status">{<UiText text={message}/>}</p>
  <section className="health-section"><h2><UiText text="存储状态"/></h2><div className="health-stats"><div><strong>{state?.totals.archived ?? 0}</strong><span><UiText text="原图已归档"/></span></div><div><strong>{state?.totals.displays ?? 0}</strong><span><UiText text="云端展示图"/></span></div><div><b>{<UiText text={state?.online ? '小服务器在线' : '小服务器未连接'}/>}</b><span>{<UiText text={state?.config?.free_bytes != null ? '最近报告可用空间：' + bytes(state.config.free_bytes) : '原图保留在云端，等待归档'}/>}</span></div></div><p className="health-muted"><UiText text="列表使用云端图片。打开大图时尝试读取小服务器原图，读取失败继续显示云端图片。未归档的照片沿用现有云端原图。"/></p></section>
  <section className="health-section"><h2><UiText text="小服务器配对"/></h2><button className="primary" disabled={busy || !state?.configured} onClick={() => void pair()}><Download size={16} /><UiText text="下载配对文件"/></button><p className="health-muted"><UiText text="将配对文件用于独立照片程序的首次设置；程序使用 10759 端口，不影响饮食分析。归档可先运行，不需要 Tunnel。"/></p><form onSubmit={save}><label style={{ marginTop: 18 }}><UiText text="Tunnel HTTPS 地址"/><input type="url" value={origin} onChange={e => setOrigin(e.target.value)} placeholder="https://photos.example.com" /></label><label style={{ flexDirection: 'row', alignItems: 'center', margin: '16px 0' }}><input style={{ width: 'auto' }} type="checkbox" checked={archive} onChange={e => {setArchive(e.target.checked);if(!e.target.checked)setAutoRelease(false);}} /><UiText text="允许小服务器主动归档照片"/></label><label style={{ flexDirection: 'row', alignItems: 'center', margin: '16px 0' }}><input style={{ width: 'auto' }} type="checkbox" checked={enabled} onChange={e => {setEnabled(e.target.checked);if(!e.target.checked)setAutoRelease(false);}} /><UiText text="启用小服务器原图读取"/></label><section className="photo-auto-release-settings"><h3><UiText text="自动释放云端原图"/></h3><label style={{flexDirection:"row",alignItems:"center",gap:10}}><input type="checkbox" style={{width:"auto"}} checked={autoRelease} disabled={!archive||!enabled} onChange={e=>setAutoRelease(e.target.checked)}/><UiText text="校验归档后自动释放云端原图"/></label><p className="health-muted"><UiText text="每五分钟小批量检查已归档照片。原图与云端展示图均校验通过、原图可读取且没有分析任务时才处理；小服务器原图与云端展示图保留。"/></p>{autoRelease&&!state?.config?.auto_release_enabled&&<label style={{flexDirection:"row",alignItems:"center",gap:10}}><input type="checkbox" style={{width:"auto"}} required checked={backupConfirmed} onChange={e=>setBackupConfirmed(e.target.checked)}/><UiText text="我已为小服务器原图配置并确认独立备份"/></label>}<p className="health-muted"><UiText text="开关默认关闭。关闭后不再新增释放任务，已开始的任务会继续校验完成；失败保留并重试。独立备份由你确认，系统不代替备份。"/></p>{state?.config?.auto_release_last_run&&<p className="health-muted"><UiText text="最近检查："/>{new Date(state.config.auto_release_last_run).toLocaleString()} · <UiText text="本次已释放："/>{state.config.auto_release_last_released??0}</p>}{state?.config?.auto_release_last_error&&<p className="health-muted"><UiText text={state.config.auto_release_last_error}/></p>}</section><button disabled={busy}><UiText text="保存设置"/></button></form></section>
  <section className="health-section"><h2><UiText text="最近照片"/></h2>{!state?.files.length && <p className="health-muted"><UiText text="暂无照片。"/></p>}{state?.files.map(f => <div className="health-batch" key={f.id}><div><a href={'/api/images/' + f.id} target="_blank" rel="noreferrer"><UiText text="查看照片 ·"/>{f.id.slice(0, 8)}</a><small><UiText text="原图"/>{bytes(f.original_bytes)} <UiText text="· 展示图"/>{bytes(f.display_bytes)} · {<UiText text={f.archived_at ? '已校验归档' : '等待归档'}/>}</small></div>{f.release_state==='prepared'?<small><UiText text="自动释放处理中"/></small>:f.cloud_original ? <button disabled={busy || !f.archived_at || !state.online || !state.config?.enabled} onClick={() => void release(f.id)}><UiText text="释放云端原图"/></button> : <small><UiText text="云端保留展示图"/></small>}</div>)}<p className="health-muted"><UiText text="释放前要求小服务器原图可读取、云端展示图校验通过、没有待处理分析任务，并由你确认独立备份。自动释放默认关闭；手动释放仍需逐张确认独立备份。"/></p></section>
 </main>;
}
