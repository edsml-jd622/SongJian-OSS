import { UiText } from '@/components/language';
import { mealResearchSchema } from '@/lib/meal-research';

export default function MealResearch({ research }: { research: unknown }) {
 const parsed = mealResearchSchema.safeParse(research);
 if (!parsed.success) return null;
 const value = parsed.data;
 return <div className="meal-research">
  {value.status === 'searched' ? <><b><UiText text="联网检索参考"/></b>{value.sources.length ? <ul>{value.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a><small>{new URL(source.url).hostname}</small></li>)}</ul> : <p><UiText text="已联网检索，但未取得可展示的有效来源；营养仍为估算。"/></p>}<small><UiText text="来源为本次分析检索资料；实际份量仍按你提供的餐食信息估算，修改后的营养不代表来源原值。"/></small></> : <p>{<UiText text={value.status === 'not_used' ? '本次未使用联网检索，按所提供的餐食信息估算。' : '当前模型或账号未开放搜索，本次按所提供的餐食信息估算。'}/>}</p>}
 </div>;
}
