import { UiText, LanguageSwitch } from '@/components/language';
import { requireSiteUser } from '@/app/site-auth';
import { isSpaceMember } from '@/lib/owner';
import Space from './space';
export const dynamic = 'force-dynamic';
export default async function Page() {
 const user = await requireSiteUser('/space');
 if (!(await isSpaceMember())) return <main className="access-page"><LanguageSwitch/><h1><UiText text="这里是我的私人空间。"/></h1><p><UiText text="此账号没有访问权限。"/></p><a href="/"><UiText text="返回摄影作品"/></a><a href="/signout?return_to=%2F"><UiText text="退出账号"/></a></main>;
 return <Space />;
}
