// SPDX-License-Identifier: MIT
import { authorize } from '@/lib/owner';
import { env } from '@/lib/space-env';
import { currentSpace } from '@/lib/space-context.mjs';
import { env as rawEnv } from 'cloudflare:workers';
import { activeSpaces } from '@/lib/invite-spaces.mjs';
import { gymWebsiteSession } from '@/lib/website-auth.mjs';
export const dynamic = 'force-dynamic';
async function handle(request: Request) {
 const denied=await authorize(request,!['GET','HEAD'].includes(request.method));if(denied)return denied;
 const scope=currentSpace()?.id??'owner';
 if(request.headers.get('X-Private-Space')!==scope)return Response.json({error:'训练空间已改变，请刷新松间。'},{status:409});
 if(!env.OPEN_GYM)return Response.json({error:'训练服务尚未安装，请稍后再试。'},{status:503});
 const headers=new Headers(request.headers);
 for(const key of [...headers.keys()])if(key.startsWith('x-songjian-'))headers.delete(key);
 headers.delete('cookie');headers.delete('authorization');
 for(const key of [...headers.keys()])if(key.startsWith('oai-authenticated-user-')||key.startsWith('cf-access-'))headers.delete(key);
 headers.set('X-SongJian-OpenGym-Space',scope);
 if(new URL(request.url).pathname.startsWith('/api/open-gym/mobile/')){
  const proof=await gymWebsiteSession(request,rawEnv,await activeSpaces(rawEnv));
  if(!proof||proof.space!==scope)return Response.json({error:'登录已失效，请重新登录。',code:'reauth'},{status:401});
  headers.set('X-SongJian-Gym-Version',String(proof.version));
 }
 // Vinext supplies a NextRequest wrapper, not necessarily a native Request.
 const response=await env.OPEN_GYM.fetch(new Request(request.url,{method:request.method,headers,redirect:'manual',...(!['GET','HEAD'].includes(request.method)?{body:request.body}:{})}));
 // A service-binding response has immutable headers. The host adds its normal
 // privacy/security headers, so return a fresh mutable response to the framework.
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers:new Headers(response.headers)});
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE, handle as PATCH };
