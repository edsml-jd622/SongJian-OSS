import { authorize } from './owner';
import { currentSpace } from './space-context.mjs';
import { env } from './space-env';
import { assistantJson } from './private-assistant-queue';

export async function checkSpace(request: Request, write = false) {
 const denied = await authorize(request, write);
 if (denied) return denied;
 if (request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) {
  return assistantJson({ error: '私人空间已改变，请刷新页面。' }, 409);
 }
 if (!env.DB) return assistantJson({ error: '私人记录暂不可用。' }, 503);
 return null;
}
