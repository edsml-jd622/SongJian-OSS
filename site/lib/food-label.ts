import { z } from 'zod';
import { nutritionSchema } from './meal-composition.ts';

const number = z.number().finite().min(0).max(100000).nullable();
export const foodLabelResultSchema = z.object({
 name: z.string().trim().min(1).max(100).optional(),
 ai: z.object({estimated:z.boolean(),reason:z.string().trim().min(1).max(500)}).strict().optional(),
 basis: z.object({ amount:z.number().finite().positive().max(100000), unit:z.enum(['g','ml','份']) }).strict().nullable(),
 basis_kind: z.enum(['serving','weight']).nullable(),
 nutrition: z.object({calories_kcal:number,protein_g:number,carbs_g:number,fat_g:number}).strict(),
 complete: z.boolean(),
}).strict().superRefine((value,ctx)=>{
 const complete = !!value.basis && !!value.basis_kind && Object.values(value.nutrition).every(n=>n!==null);
 if(value.complete!==complete || (!!value.basis !== !!value.basis_kind) || (value.basis_kind==='weight' && (value.basis?.amount!==100 || value.basis.unit==='份')))
  ctx.addIssue({code:'custom',message:'计量基准与营养完整状态不一致。'});
});
export type FoodLabelValues = ReturnType<typeof foodLabelValues>;
export type FoodLabelResult = z.infer<typeof foodLabelResultSchema>;
export const foodLabelAiResultSchema = foodLabelResultSchema.refine(value=>value.complete&&!!value.name&&!!value.ai,{message:'AI 未返回完整食物信息。'});
export function foodLabelValues(result:FoodLabelResult) {
 if(!result.complete || !result.basis) throw new Error('未能完整识别，原表单已保留。请让完整营养表清晰入镜后重拍。');
 return {basis:result.basis,nutrition:nutritionSchema.parse(result.nutrition),...(result.name?{name:result.name}:{}),...(result.ai?{ai:result.ai}:{})};
}
