import { UiText, LanguageSwitch } from '@/components/language';
import { requireSiteUser } from '@/app/site-auth';
import { isOwner } from '@/lib/owner';
import StoragePanel from './storage-panel';
import '../health/health.css';
export const dynamic = 'force-dynamic';
export default async function Page() {
 await requireSiteUser('/space/storage');
 if (!(await isOwner())) return <main className="access-page"><LanguageSwitch/><h1><UiText text="此账号没有访问权限。"/></h1><a href="/"><UiText text="返回摄影作品"/></a></main>;
 return <StoragePanel />;
}
