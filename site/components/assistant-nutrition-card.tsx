'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useRef, useState } from 'react';
import type { AssistantNutritionDraft } from '@/lib/private-assistant';
import { spaceApi } from './use-space-data';

const nutrients = [
 ['calories_kcal', '热量', 'kcal'],
 ['protein_g', '蛋白质', 'g'],
 ['carbs_g', '碳水', 'g'],
 ['fat_g', '脂肪', 'g'],
] as const;
type Receipt = { id: string; expected: string };
type Phase = 'draft' | 'saving' | 'applied' | 'undoing' | 'undone' | 'dismissed';

export default function AssistantNutritionCard({ draft }: { draft: AssistantNutritionDraft }) {
 const [phase, setPhase] = useState<Phase>('draft');
 const [receipt, setReceipt] = useState<Receipt | null>(null);
 const [error, setError] = useState('');
 const busy = useRef(false);
 const status = useRef<HTMLParagraphElement>(null);

 async function save(undo: boolean) {
  if (busy.current || (undo && !receipt)) return;
  const body = undo ? { action: 'undo', id: receipt?.id, expected: receipt?.expected } : {
   action: 'apply', hash: draft.hash, expected: draft.expected,
  };
  busy.current = true;
  setPhase(undo ? 'undoing' : 'saving');
  setError('');
  status.current?.focus({ preventScroll: true });
  try {
   const result = await spaceApi<Receipt>('/api/nutrition-coach?tz=' + encodeURIComponent(draft.timeZone), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
   });
   setReceipt(result);
   setPhase(undo ? 'undone' : 'applied');
   window.dispatchEvent(new Event('songjian-assistant-workflow-updated'));
   window.dispatchEvent(new Event('nutrition-goals-updated'));
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : '目标保存失败，请重试。');
   setPhase(undo ? 'applied' : 'draft');
  } finally {
   busy.current = false;
  }
 }

 const reviewing = phase === 'draft' || phase === 'saving';
 return <ControlI18n as="section" className="assistant-goals" aria-label="每日摄入目标草稿">
  {reviewing && <>
   <h3><LabelI18n text={"每日摄入目标草稿"}/></h3>
   <dl>{nutrients.map(([key, label, unit]) => <div key={key}>
    <dt>{label}</dt><dd>{draft.before[key] === draft.after[key] ? draft.after[key] : draft.before[key] + ' → ' + draft.after[key]} {unit}</dd>
   </div>)}</dl>
  </>}
  <p ref={status} tabIndex={-1} role="status">{{
   draft: '确认后更新这个空间的目标。',
   saving: '正在应用每日目标…',
   applied: '已更新每日摄入目标。',
   undoing: '正在撤销目标调整…',
   undone: '已恢复到调整前的目标。',
   dismissed: '已取消这份目标草稿。',
  }[phase]}</p>
  {error && <p className="assistant-error" role="alert">{error}</p>}
  {reviewing && <div className="assistant-goal-actions">
   <button type="button" disabled={phase === 'saving'} onClick={() => {
    setPhase('dismissed');
    setError('');
    status.current?.focus({ preventScroll: true });
   }}><LabelI18n text={"取消"}/></button>
   <button type="button" className="assistant-goal-primary" disabled={phase === 'saving'} onClick={() => void save(false)}><LabelI18n text={"确认应用"}/></button>
  </div>}
  {(phase === 'applied' || phase === 'undoing') && <div className="assistant-goal-actions">
   <button type="button" disabled={phase === 'undoing'} onClick={() => void save(true)}><LabelI18n text={"撤销本次调整"}/></button>
  </div>}
 </ControlI18n>;
}
