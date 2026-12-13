import {notFound} from 'next/navigation';
import {readSharedDay,shareUrl} from '@/lib/daily-share-server';
import DailyShareCard from '@/components/daily-share-card';
import SharedDayActions from '@/components/shared-day-actions';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{id:string}>}){
 const {id}=await params,value=await readSharedDay(id);
 if(!value)return {title:'分享已失效 · 松间',robots:{index:false,follow:false},referrer:'no-referrer' as const};
 const title=value.snapshot.date+' · 饮食与训练 · 松间',description=`${value.snapshot.meals.length} 餐饮食 · ${value.snapshot.workouts.length} 次训练`;
 return {title,description,robots:{index:false,follow:false,noarchive:true},referrer:'no-referrer' as const,alternates:{canonical:shareUrl(id)},openGraph:{title,description,url:shareUrl(id),type:'website'},twitter:{card:'summary',title,description}};
}
export default async function SharedDay({params}:{params:Promise<{id:string}>}){
 const {id}=await params,value=await readSharedDay(id);if(!value)notFound();
 return <main className="shared-day-page"><DailyShareCard snapshot={value.snapshot}/><SharedDayActions snapshot={value.snapshot} link={shareUrl(id)}/></main>;
}
