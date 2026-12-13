'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useState } from 'react';
import { nutrients } from '@/lib/meal';
import { nutritionSchema, type FoodDefinition } from '@/lib/meal-composition';
import { updateNutritionText, type NutrientKey, type NutritionText } from '@/lib/food-editing';

const labels = { calories_kcal: '热量 (kcal)', protein_g: '蛋白质 (g)', carbs_g: '碳水 (g)', fat_g: '脂肪 (g)' };
export default function NutritionFields({ initial, onChange, onDirtyChange }: { initial: FoodDefinition['nutrition']; onChange: (value: FoodDefinition['nutrition'], valid: boolean) => void; onDirtyChange?: (dirty: boolean) => void }) {
 const [text, setText] = useState<NutritionText>(() => Object.fromEntries(nutrients.map(k => [k, initial === null ? '' : String(initial[k])])) as NutritionText);
 const [recent, setRecent] = useState<NutrientKey[]>([]), [computed, setComputed] = useState<NutrientKey>(), [error, setError] = useState('');
 return <><div className="food-nutrient-grid">{nutrients.map(key => <label key={key}>{<UiText text={labels[key]}/>}{computed === key && <small className="nutrient-auto"><UiText text="自动计算"/></small>}<LocalizedControl as="input" aria-label={labels[key]} type="number" inputMode="decimal" min="0" max="100000" step="any" value={text[key]} placeholder="待填写" onChange={event => {
  const next = updateNutritionText(text, recent, key, event.target.value); setText(next.text); setRecent(next.recent); setComputed(next.computed); setError(next.error);
  onDirtyChange?.(nutrients.some(k => next.text[k] !== (initial === null ? '' : String(initial[k]))));
  const empty = nutrients.every(k => next.text[k].trim() === ''), full = nutrients.every(k => next.text[k].trim() !== '');
  const parsed = nutritionSchema.safeParse(Object.fromEntries(nutrients.map(k => [k, Number(next.text[k])])));
  onChange(!empty && full && parsed.success ? parsed.data : null, empty || (full && parsed.success && !next.error));
 }} /></label>)}</div>{error && <p role="alert" className="form-error">{<UiText text={error}/>}</p>}</>;
}
