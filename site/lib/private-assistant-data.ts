import { deviceToday, shiftMealDate } from './meal-diary';
import { dietHistoryEvidence, normalizeWeights } from './nutrition-coach';
import {changes,goalOn,type GoalRow} from './goal-history';
import {defaultGoals} from './meal-diary';
import { buildIntakeDays } from './nutrition-coach-server';
import { assistantDateRange, assistantDomains, assistantTerms, projectWeight, weightGoal, type AssistantDomain, type AssistantQuestion, type AssistantSource } from './private-assistant';
import { possessionCosts, type PossessionSummary } from './possessions';
import { possessionDeadlines } from './possessions-insights';
import exerciseNames from '../integrations/open-gym/upstream/frontend/src/exercise-names/zh.js';
import { healthMetrics, metricLabels } from './health-contract';
import type { LifeRecord } from './record';
import { readOpenGymProfile } from './open-gym/server.mjs';

type Row = Record<string, unknown>;
type Range = { from: string; to: string } | null;
const section = (name: string) => '/space?section=' + name;
const sources: Record<AssistantDomain, [string, string]> = {
 diet: ['饮食记录与食物库', section('meal')],
 gym: ['openGym 与训练记录', section('fitness')],
 health: ['健康数据', '/space/health'],
 journal: ['日记', section('journal')],
 media: ['文娱', section('library')],
 items: ['物品', section('possessions')],
 photo: ['摄影作品', section('photo')],
 study: ['旧学习记录', section('overview')],
};

const recordFields = `title,date,status,substr(json_extract(detail,'$.notes'),1,4000) AS notes`;
const recordData = `substr(json_remove(detail,'$.composition','$.mealAnalysisInput','$.photoMetadata','$.metadata'),1,5500) AS detail`;
const records = (kind: string, fields = recordData) => ({
 table: "(SELECT * FROM records WHERE kind IN (" + kind + ") AND json_valid(detail))",
 fields: recordFields + ',' + fields, date: 'date', search: "title || ' ' || detail",
});
const catalog = {
 diet: [records("'meal'"), { table: 'favorite_foods', fields: 'substr(food,1,3500) AS food', date: 'substr(created_at,1,10)', search: 'food' },
  { table: 'meal_presets', fields: 'substr(value,1,3500) AS preset', date: 'substr(created_at,1,10)', search: 'value' }],
 gym: [records("'fitness'", "json_extract(detail,'$.minutes') AS minutes,json_extract(detail,'$.energyKcal') AS energyKcal"), { table: 'training_documents', fields: 'kind,substr(value,1,3500) AS training', date: 'substr(updated_at,1,10)', search: 'value' }],
 journal: [{ table: 'journal_entries', fields: 'date,title,substr(plain_text,1,24000) AS text', date: 'date', search: "title || ' ' || plain_text" }],
 media: [records("'book','movie','music','game'", "kind,substr(json_extract(detail,'$.media'),1,3500) AS media")],
 items: [{ table: 'possessions', fields: "json_remove(summary,'$.cover','$.id','$.revision') AS summary,substr(json_extract(data,'$.notes'),1,3000) AS notes,substr(json_extract(data,'$.events'),1,3500) AS events", date: "json_extract(summary,'$.purchaseDate')", search: 'data' }],
 photo: [records("'photo'", "published,substr(json_extract(detail,'$.tags'),1,1000) AS tags,json_extract(detail,'$.category') AS category")],
 study: [records("'study'")],
 health: [],
} satisfies Record<AssistantDomain, Dataset[]>;

type Dataset = { table: string; fields: string; date: string; search: string };
const between = (range: Range) => range ? [range.from, range.to] : [];

function boundedRows(rows: Row[], maxChars: number, terms: string[] = []) {
 const excerpts: Row[] = [];
 let used = 0;
 for (const row of rows) {
  const excerpt = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null).map(([key, value]) => {
   if (typeof value !== 'string' || value.length <= 1250) return [key, value];
   const text = value.toLowerCase();
   const match = terms.map(term => text.indexOf(term.toLowerCase())).find(index => index >= 0) ?? 0;
   const start = Math.max(0, match - 180);
   return [key, (start ? '…' : '') + value.slice(start, start + 1249) + (start + 1249 < value.length ? '…' : '')];
  }));
  const size = JSON.stringify(excerpt).length;
  if (used + size > maxChars) break;
  used += size;
  excerpts.push(excerpt);
 }
 return excerpts;
}

async function retrieve(db: D1Database, data: Dataset, range: Range, terms: string[], includeRecent: boolean, limit: number) {
 const score = terms.map((_, i) => `(instr(lower(${data.search}),lower(?${i + 1}))>0)*${i < 4 ? 3 : 1}`).join('+') || '0';
 const filter = range ? ` WHERE ${data.date} BETWEEN ?${terms.length + 1} AND ?${terms.length + 2}` : '';
 const ranked = `SELECT ${data.fields},${data.date} AS recordDate,${score} AS relevance FROM ${data.table}${filter}`;
 const query = `SELECT *,COUNT(*) OVER() AS matchingRows FROM (${ranked})${includeRecent ? '' : ' WHERE relevance>0'} ORDER BY relevance DESC,recordDate DESC LIMIT ${limit}`;
 const rows = (await db.prepare(query).bind(...terms, ...between(range)).all<Row>()).results;
 const count = Number(rows[0]?.matchingRows ?? 0);
 return { matchingRows: count, // relevance is a ranking signal, not proof of a match.
  excerpts: boundedRows(rows.map(({ matchingRows: _count, relevance, ...row }) => ({ ...row, keywordMatch: Number(relevance) > 0 })), 4400, terms) };
}

const searchableRecords={
 foods:{data:catalog.diet[1],name:'个人食物库',page:'meal&mealTab=foods'},
 meals:{data:catalog.diet[0],name:'饮食记录',page:'meal'},
 journal:{data:catalog.journal[0],name:'日记',page:'journal'},
 media:{data:catalog.media[0],name:'文娱',page:'library'},
 items:{data:catalog.items[0],name:'物品',page:'possessions'},
 training:{data:catalog.gym[1],name:'训练资料',page:'fitness'},
 study:{data:catalog.study[0],name:'学习记录',page:'overview'},
 travel:{data:{table:'travel_plans',fields:'title',date:'substr(updated_at,1,10)',search:'title'},name:'旅行计划',page:'travel'},
 pets:{data:{table:'pet_profiles',fields:"json_extract(payload,'$.name') AS name,json_extract(payload,'$.breed') AS breed",date:'substr(created_at,1,10)',search:"json_extract(payload,'$.name')"},name:'宠物档案',page:'pets'},
 schedule:{data:{table:'schedule_entries',fields:"json_extract(payload,'$.title') AS title,kind,json_extract(payload,'$.start') AS start",date:'local_date',search:'payload'},name:'日程与待办',page:'schedule'},
 finance:{data:{table:'finance_entries',fields:'name,kind,amount AS amountMinor,currency,category',date:'entry_date',search:"name||' '||category"},name:'记账',page:'finance'},
 subscriptions:{data:{table:'finance_subscriptions',fields:'name,state,amount AS amountMinor,currency',date:'due_date',search:'name'},name:'订阅',page:'subscriptions'},
} satisfies Record<string,{data:Dataset;name:string;page:string}>;

export async function searchAssistantRecords(db:D1Database,domain:keyof typeof searchableRecords,terms:string[]) {
 const {data,name,page}=searchableRecords[domain];
 const {matchingRows,excerpts}=await retrieve(db,data,null,terms,false,5);
 const detail='关键词「'+terms.join('、')+'」，匹配 '+matchingRows+' 条';
 return {source:{name,href:section(page),detail},answer:name+' · '+detail+'\n'+JSON.stringify(excerpts).slice(0,3600)};
}

function sumField(rows: Awaited<ReturnType<typeof buildIntakeDays>>, key: 'calories_kcal' | 'protein_g' | 'carbs_g' | 'fat_g') {
 return Math.round(rows.reduce((sum, day) => sum + (day.total?.[key] ?? 0), 0) * 100) / 100;
}
async function dietFacts(db: D1Database, today: string, range: Range, zone:string) {
 const from = shiftMealDate(today, -14);
 const meals = db.prepare("SELECT id,kind,title,date,status,detail FROM records WHERE kind='meal' AND date>=? AND date<=? ORDER BY date,id").bind(from, today);
 const goals = db.prepare("SELECT value FROM meal_goals WHERE id='owner'");
 const available = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='nutrition_coach_days'").first();
 const [mealRows, goalRows, marks] = await db.batch<Row>([
  meals, goals, available ? db.prepare('SELECT date,signature FROM nutrition_coach_days WHERE date>=? AND date<=?').bind(from, today) : db.prepare('SELECT NULL AS date,NULL AS signature WHERE 0'),
 ]);
 const records = mealRows.results as unknown as LifeRecord[];
 const settings=available?await db.prepare("SELECT value FROM nutrition_coach_config WHERE id=1").first<string>('value'):null;
 const expectedMeals=settings?JSON.parse(settings).dailyMeals:undefined;
 const days = await buildIntakeDays(records, new Map(marks.results.map(x => [x.date, x.signature])), today, 15,expectedMeals);
 const evidence = dietHistoryEvidence(days, today);
 const current = days.at(-1)!;
 let requestedPeriod = null;
 if (range) {
  const dayCount = (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1;
  if (dayCount <= 366) {
   const fetched = await db.prepare("SELECT id,kind,title,date,status,detail FROM records WHERE kind='meal' AND date BETWEEN ? AND ? ORDER BY date,id LIMIT 1201")
    .bind(range.from, range.to).all<LifeRecord>();
   const markers = available ? await db.prepare('SELECT date,signature FROM nutrition_coach_days WHERE date BETWEEN ? AND ?')
    .bind(range.from, range.to).all<{ date: string; signature: string }>() : { results: [] };
   if (fetched.results.length <= 1200) {
    const byDay = await buildIntakeDays(fetched.results, new Map(markers.results.map(x => [x.date, x.signature])), range.to, dayCount,expectedMeals,today);
    const validDays = byDay.filter(day => day.total);
    const confirmedDays = validDays.filter(day => day.complete);
    const sum = (rows: typeof byDay) => rows.length ? { calories_kcal: sumField(rows, 'calories_kcal'), protein_g: sumField(rows, 'protein_g'),
     carbs_g: sumField(rows, 'carbs_g'), fat_g: sumField(rows, 'fat_g') } : null;
    const history=available?changes((await db.prepare('SELECT before_value,after_value,source,created_at,effective_date FROM nutrition_coach_history ORDER BY created_at DESC,rowid DESC').all<GoalRow>()).results,zone):[];
    const targets=byDay.map(day=>({date:day.date,goals:goalOn(day.date,history,JSON.parse(String(goalRows.results[0]?.value??JSON.stringify(defaultGoals))))}));
    const goalPeriods=targets.filter((item,i)=>!i||JSON.stringify(item.goals)!==JSON.stringify(targets[i-1].goals));
    requestedPeriod = { ...range, dayCount,goalPeriods,freeDates:byDay.filter(d=>d.unknown).map(d=>d.date), daysWithMeals: byDay.filter(day => day.meals).length, daysWithKnownTotals: validDays.length,
     confirmedDays: confirmedDays.length, recordedTotal: sum(validDays), confirmedTotal: sum(confirmedDays) };
   }
  }
 }
 return { ...evidence, requestedPeriod, today: { date: today, freeEating:current.unknown, meals: current.meals, total: current.total, confirmedComplete: current.complete }, goal: goalRows.results[0]?.value ?? null };
}

async function inventoryFacts(db: D1Database, range: Range, today: string, question: string) {
 const from = range?.from ?? '0001-01-01';
 const to = range?.to ?? today;
 const queries = [db.prepare(`WITH ledger AS (
   SELECT json_extract(summary,'$.currency') AS currency,json_extract(summary,'$.purchaseDate') AS date,'purchase' AS kind,json_extract(summary,'$.price') AS amount FROM possessions
   UNION ALL
   SELECT json_extract(summary,'$.currency'),json_extract(event.value,'$.date'),json_extract(event.value,'$.type'),json_extract(event.value,'$.amount')
   FROM possessions,json_each(data,'$.events') event WHERE json_extract(event.value,'$.type') IN ('expense','sale')
  ) SELECT currency,
  sum(CASE WHEN kind='purchase' THEN amount ELSE 0 END) AS purchases,
  sum(CASE WHEN kind='expense' THEN amount ELSE 0 END) AS expenses,
  sum(CASE WHEN kind='sale' THEN amount ELSE 0 END) AS sales
  FROM ledger WHERE date BETWEEN ? AND ? GROUP BY currency`).bind(from, to)];
 const care = /保修|保质|过期|到期|退货|warranty|expiry/i.test(question);
 if (care) queries.push(db.prepare(`SELECT summary FROM possessions WHERE json_extract(summary,'$.status')='active'
  AND json_extract(summary,'$.care') IS NOT NULL LIMIT 1001`));
 const [money, cared] = await db.batch<Row>(queries);
 const until = range?.to ?? shiftMealDate(today, 30);
 const deadlines = cared?.results.slice(0, 1000).flatMap(({ summary }) => {
  const item = JSON.parse(String(summary)) as PossessionSummary;
  return possessionDeadlines(item).filter(deadline => deadline.date >= (range?.from ?? today) && deadline.date <= until)
   .map(deadline => ({ ...deadline, name: item.name }));
 }).sort((a, b) => a.date.localeCompare(b.date));
 return { purchaseAndEventTotals: { from, to, currencyTotalsMinorUnits: money.results },
  upcomingDeadlines: care ? { from: range?.from ?? today, to: until, items: deadlines?.slice(0, 40),
   partial: (cared?.results.length ?? 0) > 1000 || (deadlines?.length ?? 0) > 40 } : null };
}

async function photoFacts(db: D1Database) {
 const result = await db.prepare(`SELECT json_extract(album.value,'$.title') AS title,
  json_extract(album.value,'$.subtitle') AS subtitle,json_extract(album.value,'$.intro') AS intro,
  json_extract(album.value,'$.published') AS published,json_array_length(album.value,'$.photoIds') AS photoCount,
  json_extract(album.value,'$.videoId') IS NOT NULL AS hasVideo
  FROM photography_settings,json_each(value,'$.series') album WHERE id='main'`).all<Row>();
 return boundedRows(result.results, 2700);
}

async function healthFacts(db: D1Database, range: NonNullable<Range>, question: string) {
 const subset = healthMetrics.filter(metric => question.includes(metricLabels[metric]) || question.toLowerCase().includes(metric));
 const metrics = subset.length ? subset : healthMetrics;
 const group = await db.prepare(`SELECT metric,unit,substr(start_utc,1,10) AS utcDate,count(*) AS sampleCount,
   round(avg(json_extract(raw_sample,'$.value')),2) AS sampleMean,
   max(json_extract(raw_sample,'$.value')) AS sampleMax,min(json_extract(raw_sample,'$.value')) AS sampleMin
   FROM health_samples WHERE metric IN (${metrics.map(() => '?').join(',')}) AND start_utc>=? AND start_utc<?
   GROUP BY metric,unit,utcDate ORDER BY utcDate DESC,metric LIMIT 85`)
  .bind(...metrics, range.from, shiftMealDate(range.to, 1)).all<Row>();
 const latest = await db.prepare(`SELECT metric,unit,start_utc AS startUtc,end_utc AS endUtc,
   json_extract(raw_sample,'$.value') AS value,json_extract(raw_sample,'$.stage') AS stage
   FROM health_samples WHERE metric IN (${metrics.map(() => '?').join(',')}) AND start_utc>=? AND start_utc<?
   ORDER BY start_utc DESC LIMIT 24`).bind(...metrics, range.from, shiftMealDate(range.to, 1)).all<Row>();
 return { ...range, notes: '按 UTC 日期归组；这是已同步样本，均值为样本均值，步数和能量样本可能重叠，不能直接相加。', sampleGroups: boundedRows(group.results, 4200), latestSamples: boundedRows(latest.results, 2200) };
}

export async function syncedWeights(db: D1Database, today: string, zone: string) {
 const rows = await db.prepare(`SELECT start_utc AS time,unit,json_extract(raw_sample,'$.value') AS weight
  FROM health_samples WHERE metric='body_mass' AND start_utc>=? AND start_utc<? ORDER BY start_utc DESC LIMIT 500`)
  .bind(shiftMealDate(today, -56), shiftMealDate(today, 2)).all<{ time: string; unit: string; weight: number }>();
 return normalizeWeights(rows.results.flatMap(row => {
  const unit = row.unit?.toLowerCase();
  const factor = /^(kg|kilograms?)$/.test(unit) ? 1 : /^(lbs?|pounds?)$/.test(unit) ? 0.45359237 : 0;
  const instant = new Date(row.time);
  if (!factor || typeof row.weight !== 'number' || !Number.isFinite(instant.valueOf())) return [];
  return [{ d: deviceToday(instant, zone), w: row.weight * factor, t: instant.valueOf() }];
 }), 'kg', today);
}

type GymProfile = {
 unit?: string;
 bodyweight?: { d: unknown; w: unknown; t?: unknown }[];
 workouts?: ({ d: string; name: string; note?: string } & Row)[];
 routines?: ({ name: string } & Row)[];
 measurements?: ({ d: string } & Row)[];
 customMeasurements?: Row[];
 customEx?: { id: string; n: string }[];
};
function inRange(day: string | undefined, range: Range) {
 return !range || (typeof day === 'string' && day >= range.from && day <= range.to);
}
function gymFacts(profile: GymProfile | null, range: Range, terms: string[]) {
 if (!profile) return null;
 const workouts = (profile.workouts ?? []).filter(row => inRange(row.d, range))
  .map(({ d, name, note, entries }) => ({ date: d, name, note, entries }))
  .sort((a, b) => b.date.localeCompare(a.date));
 const measurements = (profile.measurements ?? []).filter(row => inRange(row.d, range)).sort((a, b) => String(b.d).localeCompare(String(a.d)));
 const names = new Map((profile.customEx ?? []).map(({ id, n }) => [id, n]));
 const rank = (record: Row) => terms.filter(term => JSON.stringify(record).toLowerCase().includes(term.toLowerCase())).length;
 const relevant = workouts.slice().map(row => ({
  ...row, entries: Array.isArray(row.entries) ? row.entries.map(({ id, sets, mode }: Row) => ({ exerciseId: id, exerciseName: names.get(String(id)) ?? (exerciseNames as Record<string, string>)[String(id)], sets, mode })) : [],
 })).map(row => ({ row, score: rank(row) })).sort((a, b) => b.score - a.score).slice(0, 16);
 return { unit: profile.unit, matchingWorkoutDates: workouts.length, workouts: boundedRows(relevant.map(({ row }) => ({ ...row, entries: JSON.stringify(row.entries) })), 4000, terms),
  measurementCount: measurements.length, measurements: boundedRows(measurements.slice(0, 20), 2600), customMeasurements: boundedRows(profile.customMeasurements ?? [], 1000),
  bodyweight: (profile.bodyweight ?? []).filter(row => typeof row.d === 'string' && inRange(row.d, range))
   .sort((a, b) => String(b.d).localeCompare(String(a.d)) || Number(b.t ?? 0) - Number(a.t ?? 0)).slice(0, 75).map(({d,w,t})=>({date:d,weight:w,timestamp:t})),
  routines: boundedRows((profile.routines ?? []).map(({ name, ex }) => ({ name, exercises: JSON.stringify(ex) })).slice(0, 18), 2000, terms) };
}

export async function assistantEvidence(db: D1Database, input: AssistantQuestion, owner: boolean, now = new Date()) {
 new Intl.DateTimeFormat('en', { timeZone: input.timeZone }).format();
 const today = deviceToday(now, input.timeZone);
 const target = weightGoal(input.question);
 const prior = input.history.at(-1)?.question ?? '';
 const domains = target !== null ? ['gym', 'diet'] as AssistantDomain[] : assistantDomains(input.question, prior);
 const range = assistantDateRange(input.question, today);
 const terms = assistantTerms(input.question);
 if (range && !terms.length && prior) terms.push(...assistantTerms(prior));
 const recentOverview = !domains.length && /总结|回顾|概览|做了什么|发生了什么|\boverview\b|\bsummarize\b/i.test(input.question);
 const selectedRange = range ?? (recentOverview ? { from: shiftMealDate(today, -13), to: today } : null);
 const selected = (domains.length ? domains : Object.keys(sources) as AssistantDomain[]).filter(domain => owner || domain !== 'photo');
 const nutrition = selected.includes('diet') && !!domains.length ? await dietFacts(db, today, target === null ? range : null,input.timeZone) : null;
 const profile = selected.includes('gym') && !!domains.length ? await readOpenGymProfile(db) : null;
 const gym: GymProfile | null = profile ? JSON.parse(profile.state) : null;

 if (target !== null) {
  const gymWeights = normalizeWeights(gym?.bodyweight ?? [], gym?.unit, today);
  const gymLatest = gymWeights.at(-1);
  const healthWeights = !gymLatest || gymLatest.date < shiftMealDate(today, -2)
   ? await syncedWeights(db, today, input.timeZone) : [];
  const useHealth = !!healthWeights.length && (!gymLatest || healthWeights.at(-1)!.date > gymLatest.date);
  const estimate = projectWeight(useHealth ? healthWeights : gymWeights, today, target);
  const trend = estimate.trend;
  const latest = trend.latest ? `最近一次称重是 ${trend.latest.date} 的 ${trend.latest.kg} 公斤。` : '还没有可用的近期称重。';
  const basis = trend.weekly !== null && trend.recentCount >= 3 && trend.previousCount >= 3
   ? `近 7 天平均 ${trend.recentMean} 公斤，前 7 天平均 ${trend.previousMean} 公斤，按各自称重日期估算约每周${trend.weekly < 0 ? '下降' : trend.weekly > 0 ? '上升' : '变化'} ${Math.abs(trend.weekly)} 公斤。`
   : `最近两周分别有 ${trend.recentCount} 天和 ${trend.previousCount} 天称重。`;
  const outcomes = {
   'at-target': `最近一次称重已是 ${target} 公斤。`,
   stale: '需要更新近期称重后才能估算到达时间。',
   sparse: '最近两周各需要至少 3 天称重，才能给出有依据的估算。',
   flat: '近期体重变化太小，目前无法可靠估算到达时间。',
   opposite: `按近期体重变化方向，无法推算何时到 ${target} 公斤。`,
   uncertain: '近期变化过快，或依趋势需超过半年，线性推算的误差太大，目前无法给出可靠时间。',
  };
  const headline = estimate.state === 'estimate'
   ? `如果近期体重变化速度持续，从当前一周平均体重到 ${target} 公斤，大约还需 ${estimate.weeks} 周。体重和饮食变化都会影响这个估算。`
   : outcomes[estimate.state];
  const confirmed = nutrition?.averageConfirmedIntake;
  const recorded = nutrition?.averageRecordedIntake;
  const diet = confirmed
   ? `过去 14 个已结束的日历日有 ${nutrition!.confirmedDays} 天饮食记录完整，这些天平均摄入 ${Math.round(confirmed.calories_kcal)} 千卡。`
   : recorded ? `过去 14 个已结束的日历日有 ${nutrition!.knownNutritionDays} 天可合计已记录餐食，平均 ${Math.round(recorded.calories_kcal)} 千卡，全天摄入仍待确认。`
    : '过去 14 个已结束的日历日缺少可合计的餐食营养。';
  return { answer: [headline, [latest, basis].join(''), diet].join('\n\n'), sources: [
   { name: useHealth ? sources.health[0] : sources.gym[0], href: useHealth ? sources.health[1] : sources.gym[1], detail: `${shiftMealDate(today, -13)} 至 ${today} · ${trend.recentCount + trend.previousCount} 天称重` },
   { name: sources.diet[0], href: sources.diet[1], detail: `${shiftMealDate(today, -14)} 至 ${shiftMealDate(today, -1)} · ${nutrition?.confirmedDays ?? 0} 天确认完整` },
  ] };
 }

 const found = await Promise.all(selected.map(async domain => {
  if (domain === 'health') {
   const health = domains.length ? await healthFacts(db, range ?? { from: shiftMealDate(today, -13), to: today }, input.question) : null;
   return { domain, evidence: health, count: health?.latestSamples.length ?? 0 };
  }
  const datasets = await Promise.all(catalog[domain].map(data => retrieve(db, data, selectedRange, terms, !!domains.length || !!selectedRange, domains.length ? 18 : 5)));
  const extra = domain === 'diet' ? nutrition
   : domain === 'gym' ? gymFacts(gym, range, terms)
   : domain === 'items' && domains.length ? await inventoryFacts(db, range, today, input.question)
   : domain === 'photo' && domains.length ? await photoFacts(db)
   : null;
  const excerpts = datasets.filter(data => data.matchingRows);
  if (domain === 'items') {
   for (const dataset of excerpts) dataset.excerpts = dataset.excerpts.map(row => {
    if (typeof row.summary !== 'string' || row.summary.endsWith('…')) return row;
    const item = JSON.parse(row.summary) as PossessionSummary;
    return { ...row, calculatedCostMinorUnits: possessionCosts(item, today) };
   });
  }
  return { domain, evidence: { datasets: excerpts, additional: extra }, count: excerpts.reduce((total, data) => total + data.excerpts.length, 0) };
 }));
 const references: AssistantSource[] = found.filter(({ count, domain, evidence }) =>
  count || domain === 'diet' && !!nutrition?.recordedDays || domain === 'gym' && !!gym || ['items', 'photo'].includes(domain) && !!evidence && domains.length > 0
 ).map(({ domain, count }) => ({ name: sources[domain][0], href: sources[domain][1],
  detail: [selectedRange ? `${selectedRange.from} 至 ${selectedRange.to}` : '', count ? `匹配或近期摘录 ${count} 条` : '近期汇总'].filter(Boolean).join(' · ') }));
 const evidence: Row = {};
 let size = 0;
 for (const item of found) {
  const serialized = JSON.stringify(item.evidence);
  if (size + serialized.length > 27000) continue;
  size += serialized.length;
  evidence[sources[item.domain][0]] = item.evidence;
 }
 return { input: { question: input.question, history: input.history, today, range: selectedRange, evidence }, sources: references.filter(ref => ref.name in evidence) };
}
