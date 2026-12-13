'use client';
import { Utensils, ChartColumn, BookOpen, CalendarDays } from 'lucide-react';
import ModuleNavigation from './module-navigation';
export type MealTab = 'diary' | 'calendar' | 'statistics' | 'foods';
const items = [{id:'diary',name:'记录',icon:Utensils},{id:'calendar',name:'日历',icon:CalendarDays},{id:'statistics',name:'统计',icon:ChartColumn},{id:'foods',name:'食物库',icon:BookOpen}] as const;
export default function MealNavigation({value,onChange,onAdd,addLabel='记录饮食'}:{value:MealTab;onChange:(value:MealTab)=>void;onAdd:()=>void;addLabel?:string}) {
 return <ModuleNavigation label="饮食导航" items={items} value={value} onChange={onChange} onAdd={onAdd} addLabel={addLabel}/>;
}
