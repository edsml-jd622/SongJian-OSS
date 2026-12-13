'use client';
import { lazy, Suspense, useState } from 'react';
import { Share2 } from 'lucide-react';
import SpaceThemeIcon from './space-theme-icon';
import { UiText, LocalizedControl } from './language';
import { mealImageSnapshot, type MealImageSnapshot } from '@/lib/meal-share';
import type { LifeRecord } from '@/lib/record';
const MealShareDialog=lazy(()=>import('./meal-share-dialog'));
export default function MealShare({date,records,loading}:{date:string;records:LifeRecord[];loading:boolean}) {
 const [snapshot,setSnapshot]=useState<MealImageSnapshot|null>(null);
 return <><LocalizedControl as="button" type="button" className="quiet daily-share-trigger" aria-label="分享当日饮食图片" aria-haspopup="dialog" disabled={loading} onClick={()=>setSnapshot(mealImageSnapshot(records,date))}><SpaceThemeIcon slot="share" fallback={Share2} size={16}/><UiText text="分享"/></LocalizedControl>{snapshot&&<Suspense fallback={<span role="status"><UiText text="正在生成图片…"/></span>}><MealShareDialog snapshot={snapshot} onClose={()=>setSnapshot(null)}/></Suspense>}</>;
}
