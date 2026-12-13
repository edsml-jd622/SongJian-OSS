import { z } from 'zod';

export const attachmentFormat = 'assistant-attachments-v1';
export const attachmentCount = 4;
export const attachmentOriginalBytes = 12 * 1024 * 1024;
export const attachmentImageBytes = 145000;
export const attachmentTextLength = 14000;
export const attachmentBudget = 930000;
export const attachmentDefaultQuestion = '请根据我附上的内容，说明主要信息和需要我核对的地方。';
const jpeg = z.string().max(Math.ceil(attachmentImageBytes/3)*4+23)
 .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
export const assistantAttachment = z.object({
 id: z.string().uuid(),
 name: z.string().trim().min(1).max(180).refine(name=>!/[\u0000-\u001f\u007f]/.test(name)),
 kind: z.enum(['image','document']),
 text: z.string().trim().min(1).max(attachmentTextLength).optional(),
 images: z.array(jpeg).max(2).optional(),
 excerpt: z.boolean().optional(),
}).strict().superRefine((file,ctx)=>{
 if (file.kind==='image' ? file.text!==undefined || file.images?.length!==1 : !file.text && !file.images?.length) {
  ctx.addIssue({code:'custom',message:'附件内容无效。'});
 }
});
export const assistantAttachments = z.array(assistantAttachment).min(1).max(attachmentCount).superRefine((files,ctx)=>{
 if (new Set(files.map(file=>file.id)).size!==files.length ||
     files.reduce((sum,file)=>sum+(file.images?.length ?? 0),0)>4 ||
     files.reduce((sum,file)=>sum+(file.text?.length ?? 0),0)>32000) {
  ctx.addIssue({code:'custom',message:'附件内容超过当前上限。'});
 }
});
export type AssistantAttachment = z.infer<typeof assistantAttachment>;
