import { UiText, LanguageSwitch } from '@/components/language';
import { requireSiteUser } from '@/app/site-auth';
import { isSpaceMember } from '@/lib/owner';
import HealthPanel from './health-panel';
import './health.css';
export const dynamic = 'force-dynamic';
export default async function Page() {
 const user = await requireSiteUser('/space/health');
 if (!(await isSpaceMember())) return <main className="access-page"><LanguageSwitch/><h1><UiText text="此账号没有访问权限。"/></h1><a href="/"><UiText text="返回摄影作品"/></a></main>;
 return <HealthPanel />;
}
