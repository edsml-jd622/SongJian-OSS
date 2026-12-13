import { getSiteUser } from '@/app/site-auth';
import { currentSpace } from './space-context.mjs';
export async function isOwner() {
 const user = await getSiteUser(), space = currentSpace();
 return !!user && !!space?.owner && user.email.toLowerCase() === space.email;
}
export async function isSpaceMember() {
 const user = await getSiteUser(), space = currentSpace();
 return !!user && !!space && user.email.toLowerCase() === space.email;
}
export async function authorizeOwner(request: Request, write = false) {
 if (!(await isOwner())) return Response.json({ error: '仅站主可访问个人空间。' }, { status: 403 });
 if (write && request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: '请求来源无效。' }, { status: 403 });
 return null;
}
export async function authorize(request: Request, write = false) {
 if (!(await isSpaceMember())) return Response.json({ error: '此账号没有私人空间访问权限。' }, { status: 403 });
 if (write && request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: '请求来源无效。' }, { status: 403 });
 return null;
}
