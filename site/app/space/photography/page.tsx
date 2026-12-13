import { UiText, LanguageSwitch } from '@/components/language';
import { requireSiteUser } from '@/app/site-auth';
import { isOwner } from '@/lib/owner';
import PhotographyManager from '@/components/photography-manager';
export const dynamic='force-dynamic';
export default async function Page(){await requireSiteUser('/space/photography');if(!(await isOwner()))return <main className="access-page"><h1><UiText text="此账号没有访问权限。"/></h1><a href="/"><UiText text="返回摄影主页"/></a></main>;return <><div className="standalone-language"><LanguageSwitch/></div><PhotographyManager/></>;}
