import type { Metadata } from 'next';
import { requireSiteUser } from '@/app/site-auth';
import PasswordForm from '@/components/password-form';
import '@/app/login/login.css';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '设置密码 · 松间', robots: { index: false, follow: false } };
export default async function PasswordPage() { await requireSiteUser('/space'); return <PasswordForm />; }
