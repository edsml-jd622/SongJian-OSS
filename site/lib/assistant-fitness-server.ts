import exerciseNames from '../integrations/open-gym/upstream/frontend/src/exercise-names/zh.js';
import { readOpenGymProfile, putState } from './open-gym/server.mjs';
import { fitnessPlanOutput, type AssistantFitnessDraft, type FitnessPlan } from './assistant-health-actions';

const names: Record<string, string> = exerciseNames;
const starterIds = ['3948', '0145', '0662', '0652', '0025', '0032', '0043', '0289', '0313', '0334', '0861', '1459', '0685', '0736', '1004', '0930', '0907'];
const key = (id: string, index: number) => 'songjian-assistant-' + id + '-' + (index + 1);
export const fitnessHref = '/space?section=fitness&gymTab=plan';

type Profile = {
 unit: 'kg' | 'lb';
 customEx?: { id: string; n: string }[];
 routines: { id: string; name: string; ex?: { id: string }[] }[];
 workouts: { id: string; d: string; name: string; entries?: { id: string; mode?: string; sets?: { done: boolean; r?: number; w?: number; sec?: number; min?: number }[] }[] }[];
 deleted?: { routines?: Record<string, number> };
};
function profileOf(row: Awaited<ReturnType<typeof readOpenGymProfile>>): Profile {
 const stored: Partial<Profile> = row ? JSON.parse(row.state) : {};
 return {
  customEx: [], bodyweight: [], week: {}, dayPlan: {}, lang: 'zh', ...stored,
  unit: stored.unit === 'lb' ? 'lb' : 'kg',
  workouts: stored.workouts ?? [],
  routines: stored.routines ?? [],
 } as Profile;
}

export function labelOf(profile: Pick<Profile,'customEx'>, id: string) {
 return (Object.hasOwn(names, id) ? names[id] : undefined) ?? profile.customEx?.find(e => e.id === id)?.n;
}

export function exerciseIdsByName(profile: Pick<Profile,'customEx'>, name: string) {
 const term = name.trim().toLowerCase();
 const matches = [...Object.keys(names),...(profile.customEx??[]).map(item=>item.id)]
  .filter(id=>id===name||labelOf(profile,id)?.trim().toLowerCase()===term);
 return matches.length===0 && term==='平板支撑'?['0463']:matches;
}

export async function fitnessEvidence(db: D1Database, question: string) {
 const profile = profileOf(await readOpenGymProfile(db));
 const workouts = [...profile.workouts].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 12);
 const routines = profile.routines.slice(0, 12);
 const ids = new Set([
  ...workouts.flatMap(w => (w.entries ?? []).slice(0, 10).map(e => e.id)),
  ...routines.flatMap(r => (r.ex ?? []).slice(0, 10).map(e => e.id)),
  ...Object.keys(names).filter(id => names[id].length >= 2 && question.includes(names[id])).slice(0, 25),
  ...starterIds,
 ].filter(id => !!labelOf(profile, id)));
 return {
  unit: profile.unit,
  availableExercises: [...ids].map(id => ({ id, name: labelOf(profile, id) })),
  recentWorkouts: workouts.map(w => ({
   date: w.d, name: w.name.slice(0, 120),
   exercises: (w.entries ?? []).slice(0, 10).map(e => ({
    id: e.id, mode: e.mode,
    sets: (e.sets ?? []).filter(s => s.done).slice(-5).map(({ r, w, sec, min }) => ({ r, w, sec, min })),
   })),
  })),
  existingRoutines: routines.map(r => ({ name: r.name.slice(0, 120), ids: (r.ex ?? []).slice(0, 12).map(e => e.id) })),
 };
}

export function parseFitnessPlan(value: string) {
 const json = value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
 return fitnessPlanOutput.parse(JSON.parse(json));
}

export async function labelFitnessPlan(db: D1Database, id: string, plan: FitnessPlan): Promise<AssistantFitnessDraft> {
 const profile = profileOf(await readOpenGymProfile(db));
 return { id, routines: plan.routines.map(r => ({
  name: r.name,
  exercises: r.exercises.map(exercise => {
   const label = labelOf(profile, exercise.exerciseId);
   if (!label) throw Error('动作库里找不到草稿中的动作，请重新生成计划。');
   return { label, exercise };
  }),
 })) };
}

export async function saveFitnessPlan(db: D1Database, id: string, plan: FitnessPlan) {
 // Re-read before appending so this operation composes with another device's edits.
 for (let attempt = 0; attempt < 3; attempt++) {
  const snapshot = await readOpenGymProfile(db);
  const profile = profileOf(snapshot);
  const present = new Set(profile.routines.map(r => r.id));
  const tombstones = profile.deleted?.routines ?? {};
  const additions = plan.routines.flatMap((r, index) => {
   const routineId = key(id, index);
   if (present.has(routineId) || Object.hasOwn(tombstones, routineId)) return [];
   const ex = r.exercises.map(({ exerciseId, ...config }) => {
    if (!labelOf(profile, exerciseId)) throw Error('草稿中的动作已移除，请重新生成计划。');
    return { id: exerciseId, ...config };
   });
   return [{ id: routineId, name: r.name, emoji: null, ex, _ts: Date.now() }];
  });
  if (!additions.length) return Response.json({ ok: true, href: fitnessHref });
  const response = await putState(db, {
   baseRev: snapshot?.revision ?? 0,
   baseWid: snapshot?.write_id,
   state: { ...profile, routines: [...profile.routines, ...additions] },
  });
  if (response.ok) return Response.json({ ok: true, href: fitnessHref });
  if (response.status !== 409) return response;
 }
 return Response.json({ error: '另一台设备正在同步训练，请稍后重新保存。' }, { status: 409 });
}
