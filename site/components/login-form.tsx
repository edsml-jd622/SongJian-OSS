'use client';
import { LanguageSwitch, UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Aperture, ArrowRight, LoaderCircle } from 'lucide-react';
export default function LoginForm({ enabled, emailEnabled, returnTo = '/space' }: { enabled: boolean; emailEnabled: boolean; returnTo?: string }) {
 const [mode, setMode] = useState<'password' | 'email'>('password'), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
 const [register,setRegister]=useState(false), [code,setCode]=useState('');
 const [remember, setRemember] = useState(false);
 const [mounted, setMounted] = useState(false);
 useEffect(() => { setMounted(true); }, []);
 const emailPath = enabled ? '/auth/email/start?return_to=' + encodeURIComponent(returnTo) : '/signin?return_to=' + encodeURIComponent(returnTo);
 async function login(event: React.FormEvent) {
  event.preventDefault(); if (busy) return; setBusy(true); setError('');
  try {
   const response = await fetch(register?'/auth/register':'/auth/password/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(register?{code}:{ email, password, returnTo, remember }) });
   const data = await response.json() as { error?: string; location?: string };
   if (!response.ok || !data.location) throw Error(data.error ?? '暂时无法登录，请稍后重试。');
   window.location.assign(data.location);
  } catch (e) { setError(e instanceof Error ? e.message : '暂时无法登录，请稍后重试。'); setBusy(false); }
 }
 return <main className="auth-page"><section className="auth-card" aria-labelledby="login-title">
  <LanguageSwitch/>
  <Link className="auth-brand" href="/"><Aperture size={22} /><LabelI18n text={"松间"}/></Link><h1 id="login-title">{register?<LabelI18n text={"注册私人空间"}/>:<LabelI18n text={"登录私人空间"}/>}</h1><p className="auth-subtitle">{register?<LabelI18n text={"输入邀请码后，用自己的邮箱完成验证。"}/>:<LabelI18n text={"记录自己的生活。"}/>}</p>
  {enabled && emailEnabled && !register && <ControlI18n as="div" className="auth-tabs" role="group" aria-label="登录方式"><button type="button" aria-pressed={mode === 'password'} onClick={() => { setMode('password'); setError(''); }}><LabelI18n text={"邮箱密码"}/></button><button type="button" aria-pressed={mode === 'email'} onClick={() => { setMode('email'); setError(''); }}><LabelI18n text={"邮箱验证码"}/></button></ControlI18n>}
  {error && <p className="auth-error" role="alert">{error}</p>}
  {register?<form className="auth-form" onSubmit={login}>
   <label><LabelI18n text={"邀请码"}/><ControlI18n as="input" required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={80} value={code} placeholder="粘贴站主提供的邀请码" disabled={busy} onChange={e=>setCode(e.target.value)}/></label>
   <button className="auth-submit" disabled={busy||!code.trim()}>{busy?<LabelI18n text={"正在验证…"}/>:<LabelI18n text={"验证邮箱并注册"}/>}<ArrowRight size={17}/></button>
  </form>:enabled && mode === 'password' ? <><form className="auth-form" method="post" action="/auth/password/login" onSubmit={login}>
   <label><LabelI18n text={"邮箱"}/><input type="email" name="email" autoComplete="username" inputMode="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={!mounted || busy} /></label>
   <label><LabelI18n text={"密码"}/><input type="password" name="password" autoComplete="current-password" required maxLength={256} value={password} onChange={event => setPassword(event.target.value)} disabled={!mounted || busy} /></label>
   <label className="auth-remember"><input type="checkbox" name="remember" checked={remember} onChange={event => setRemember(event.target.checked)} disabled={!mounted || busy} /><LabelI18n text={"记住登录（30天）"}/></label>
   <button className="auth-submit" disabled={!mounted || busy}>{busy ? <><LoaderCircle size={17} /><LabelI18n text={"正在登录…"}/></> : <><LabelI18n text={"登录"}/><ArrowRight size={17} /></>}</button>
  </form>{emailEnabled && <div className="auth-links"><a href="/auth/email/start?intent=password"><LabelI18n text={"通过邮箱设置或重置密码"}/></a></div>}</> : emailEnabled ? <div className="auth-form"><a className="auth-submit" href={emailPath}><LabelI18n text={"继续验证邮箱"}/><ArrowRight size={17} /></a></div> : <p className="auth-note"><LabelI18n text={"此站尚未配置登录。"}/></p>}
  {enabled&&emailEnabled&&<button type="button" className="auth-toggle-register" disabled={busy} onClick={()=>{setRegister(!register);setError('');setCode('');setPassword('')}}>{register?<LabelI18n text={"返回登录"}/>:<LabelI18n text={"有邀请码？注册私人空间"}/>}</button>}
  <p className="auth-hint"><LabelI18n text={"仅限受邀账号 · 个人数据各自独立"}/></p>
 </section></main>;
}
