import type { Metadata } from 'next';
import { env } from '@/lib/space-env';
import LoginForm from '@/components/login-form';
import { authReturnPath } from '@/lib/website-auth.mjs';
import { accessConfiguration } from '@/lib/standalone-access.mjs';
import './login.css';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '登录 · 松间', robots: { index: false, follow: false } };
export default async function LoginPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
 const params = await searchParams, value = params?.return_to;
 return <LoginForm enabled={env.WEBSITE_AUTH_ENABLED === '1' && !!env.AUTH_DB} emailEnabled={!!accessConfiguration(env)} returnTo={authReturnPath(typeof value === 'string' ? value : null)} />;
}
