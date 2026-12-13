'use client';
import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Aperture, Check, LoaderCircle } from 'lucide-react';
type AuthStatus = { authenticated: boolean; email: string | null; canSetPassword: boolean };
export default function PasswordForm() {
 const [status, setStatus] = useState<AuthStatus | null>(null), [password, setPassword] = useState(''), [confirmPassword, setConfirmPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false);
 useEffect(() => { let active = true; void fetch('/auth/status', { cache: 'no-store', credentials: 'same-origin' }).then(async response => { if (!response.ok) throw Error('暂时无法读取验证状态。'); return response.json() as Promise<AuthStatus>; }).then(data => { if (active) setStatus(data); }).catch(e => { if (active) setError((e as Error).message); }); return () => { active = false; }; }, []);
 async function save(event: React.FormEvent) {
  event.preventDefault(); if (busy) return; setBusy(true); setError('');
  if (password !== confirmPassword) { setError('两次输入的密码不一致。'); setBusy(false); return; }
  try {
   const response = await fetch('/auth/password/set', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, confirmPassword }) });
   const data = await response.json() as { error?: string };
   if (!response.ok) throw Error(data.error ?? '密码暂未保存，请重试。');
   setPassword(''); setConfirmPassword(''); setSaved(true);
  } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
 }
 return <main className="auth-page"><section className="auth-card" aria-labelledby="password-title"><Link className="auth-brand" href="/"><Aperture size={22} /><LabelI18n text={"松间"}/></Link><h1 id="password-title">{saved ? '密码已设置' : '设置登录密码'}</h1>
  {status?.email && <p className="auth-subtitle">{status.email}</p>}
  {error && <p className="auth-error" role="alert">{error}</p>}
  {saved ? <div className="auth-form"><p className="auth-note" role="status"><LabelI18n text={"以后可以使用邮箱和密码登录。其他设备上的旧登录已退出。"}/></p><a className="auth-submit" href="/space"><Check size={17} /><LabelI18n text={"进入私人空间"}/></a></div> : status?.canSetPassword ? <form className="auth-form" onSubmit={save}>
   <p className="auth-note"><LabelI18n text={"邮箱已验证。请在5分钟内完成设置。"}/></p>
   <label><LabelI18n text={"新密码"}/><input type="password" name="new-password" autoComplete="new-password" required minLength={15} maxLength={256} value={password} onChange={e => setPassword(e.target.value)} disabled={busy} /></label><p className="auth-note"><LabelI18n text={"15–128个字符，可以使用一段容易记住的长句。"}/></p>
   <label><LabelI18n text={"确认密码"}/><input type="password" name="confirm-password" autoComplete="new-password" required minLength={15} maxLength={256} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} disabled={busy} /></label>
   <button className="auth-submit" disabled={busy}>{busy ? <><LoaderCircle size={17} /><LabelI18n text={"正在保存…"}/></> : '保存密码'}</button>
  </form> : status ? <div className="auth-form"><p className="auth-note"><LabelI18n text={"设置或重置密码前，需要先验证邮箱。"}/></p><a className="auth-submit" href="/auth/email/start?intent=password"><LabelI18n text={"验证邮箱"}/></a></div> : <p className="auth-note" role="status"><LabelI18n text={"正在检查邮箱验证状态…"}/></p>}
  <div className="auth-links"><a href="/space"><LabelI18n text={"返回私人空间"}/></a><a href="/login"><LabelI18n text={"返回登录"}/></a></div>
 </section></main>;
}
