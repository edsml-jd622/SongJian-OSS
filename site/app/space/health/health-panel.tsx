'use client';
import Link from 'next/link';
import { confirmInterface } from '@/lib/language';
import { LanguageSwitch, useLanguage, UiText, LocalizedControl } from '@/components/language';
import { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, Copy, X, Heart } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { metricLabels, type healthMetrics } from '@/lib/health-contract';
type Metric = { metric: typeof healthMetrics[number]; samples: number; unverified_time: number; approximate_identity: number; unknown_unit: number; unknown_source: number; unknown_end: number; latest_start: string | null };
type Batch = { id: string; kind: string; query_start: string; query_end: string; received_at: string; sample_count: number; accepted_count: number; duplicate_count: number; truncated: number };
type Device = { id: string; label: string; created_at: string; last_seen: string | null };

async function call<T>(path: string, options?: RequestInit): Promise<T> {
 const response = await fetch(path, { cache: 'no-store', ...options });
 const body = await response.json() as T & { error?: string }; if (!response.ok) throw new Error(body.error || '操作失败，请重试。'); return body;
}
export default function HealthPanel() {
 const { language } = useLanguage();
 const date = (value: string | null) => value ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai' }).format(new Date(value)) : (language === 'en' ? 'No records yet' : '尚无记录');
 const [data, setData] = useState<{ metrics: Metric[]; batches: Batch[] }>({ metrics: [], batches: [] });
 const [devices, setDevices] = useState<Device[]>([]), [error, setError] = useState(''), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
 const [label, setLabel] = useState('我的 iPhone'), [pair, setPair] = useState<{ token: string; endpoint: string } | null>(null), [message, setMessage] = useState('');
 async function refresh() {
  setLoading(true); setError('');
  try { const [status, paired] = await Promise.all([call<typeof data>('/api/health/status'), call<{ devices: Device[] }>('/api/health/devices')]); setData(status); setDevices(paired.devices); }
  catch (e) { setError((e as Error).message); } finally { setLoading(false); }
 }
 useEffect(() => { void refresh(); }, []);
 async function create(e: React.FormEvent) {
  e.preventDefault(); if (busy) return; setBusy(true); setError(''); setMessage('');
  try { const result = await call<{ token: string; endpoint: string }>('/api/health/devices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label }) }); setPair(result); await refresh(); }
  catch (e) { setError((e as Error).message); } finally { setBusy(false); }
 }
 async function revoke(device: Device) {
  if (!confirmInterface('撤销“' + device.label + '”的健康上传权限？已保存的数据会保留。')) return;
  setBusy(true); setError('');
  try { await call('/api/health/devices', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: device.id }) }); setPair(null); await refresh(); }
  catch (e) { setError((e as Error).message); } finally { setBusy(false); }
 }
 async function copy(value: string) {
  try { await navigator.clipboard.writeText(value); setMessage('已复制'); } catch { setMessage('复制失败，请手动复制'); }
 }
 return <main className="health-page">
  <header className="health-header"><LanguageSwitch/><Link href="/space"><ArrowLeft size={17} /><UiText text="个人空间"/></Link><Link href="/space/storage"><UiText text="照片存储"/></Link></header>
  <div className="health-title"><div><Heart size={24} /><h1><UiText text="健康数据"/></h1></div><button onClick={() => void refresh()} disabled={loading}><RefreshCw size={16} /><UiText text="刷新"/></button></div>
  {error && <p className="alert" role="alert">{<UiText text={error}/>}</p>}
  <section className="health-section"><div className="health-section-title"><h2><UiText text="接收状态"/></h2><span>{<UiText text={loading ? '正在加载…' : '显示时间：北京时间'}/>}</span></div>
   <div className="health-stats"><div><strong>{data.metrics.reduce((n, m) => n + m.samples, 0).toLocaleString()}</strong><span><UiText text="已保存样本"/></span></div><div><strong>{data.metrics.length}</strong><span><UiText text="指标类型"/></span></div><div><b>{date(data.batches[0]?.received_at ?? null)}</b><span><UiText text="最近批次接收时间"/></span></div></div>
   {!loading && !data.metrics.length && <p className="health-muted"><UiText text="等待手机上传。先用测试数据确认连接，再同步健康记录。"/></p>}
   {data.metrics.map(m => <div key={m.metric} className="health-metric"><div><b>{<UiText text={metricLabels[m.metric]}/>}</b><small>{m.samples.toLocaleString()} <UiText text="条样本 · 最新已核实时间："/>{date(m.latest_start)}</small></div><span>{<UiText text={m.unverified_time > 0 && `${m.unverified_time} 条时间待核实；`}/>}{<UiText text={m.unknown_unit > 0 && `${m.unknown_unit} 条单位缺失；`}/>}{<UiText text={m.unknown_source > 0 && `${m.unknown_source} 条来源缺失；`}/>}{<UiText text={m.metric === 'sleep_analysis' && m.unknown_end > 0 && `${m.unknown_end} 条结束时间缺失；`}/>}{<UiText text={m.approximate_identity > 0 && '近似去重'}/>}</span></div>)}
   <p className="health-muted"><UiText text="这里的数量是样本条数。每日总量和睡眠时长将在单位、时间、来源及重叠规则核实后计算。"/></p>
  </section>
  <section className="health-section"><h2><UiText text="手机连接"/></h2><form onSubmit={create} className="health-pair-form"><label><UiText text="设备名称"/><input value={label} onChange={e => setLabel(e.target.value)} maxLength={60} required /></label><button className="primary" disabled={busy || !!pair}><Plus size={16} /><UiText text="生成上传令牌"/></button></form>
   {pair && <LocalizedControl as="div" className="health-pair" role="region" aria-label="本次生成的上传配置"><p><UiText text="令牌仅显示这一次，请保存到你自己的快捷指令中。关闭后无法重新查看。"/></p><label><UiText text="上传地址"/><input readOnly value={pair.endpoint} /></label><button onClick={() => void copy(pair.endpoint)}><Copy size={15} /><UiText text="复制地址"/></button><label><UiText text="Authorization 请求头"/><input type="password" readOnly value={'Bearer ' + pair.token} autoComplete="off" /></label><button onClick={() => void copy('Bearer ' + pair.token)}><Copy size={15} /><UiText text="复制认证头"/></button><button onClick={() => { setPair(null); setMessage(''); }}><X size={15} /><UiText text="完成并隐藏"/></button></LocalizedControl>}
   <p role="status">{<UiText text={message}/>}</p>
   {devices.map(d => <div key={d.id} className="health-device"><div><b>{d.label}</b><small><UiText text="最近首次批次提交："/>{date(d.last_seen)}</small></div><button disabled={busy} onClick={() => void revoke(d)}><UiText text="撤销"/></button></div>)}
  </section>
  <section className="health-section"><h2><UiText text="最近批次"/></h2>{!data.batches.length && <p className="health-muted"><UiText text="尚无已确认批次。"/></p>}{data.batches.map(b => <article className="health-batch" key={b.id}><div><b>{date(b.received_at)}</b><small><UiText text="查询范围："/>{date(b.query_start)} — {date(b.query_end)}</small><small><UiText text="新增"/>{b.accepted_count} <UiText text="· 匹配已有"/>{b.duplicate_count} <UiText text="· 提交"/>{b.sample_count}{<UiText text={b.kind === 'legacy_samples' ? ' · 原始时间待核实' : ''}/>}{<UiText text={b.truncated ? ' · 客户端报告截断' : ''}/>}</small></div><a href={'/api/health/batches/' + b.id}><UiText text="下载原始批次"/></a></article>)}</section>
 </main>;
}
