// SPDX-License-Identifier: AGPL-3.0-or-later
// No routes and no workers.dev address. Only the authenticated SongJian Worker
// may call this service binding; this program never receives website credentials.
import { handleOpenGym } from '../../lib/open-gym/server.mjs';
import { browserMobile,mobileIdentity,redeemMobile,nativeMobile,smallJSON } from '../../lib/open-gym/mobile.mjs';
type GymEnv={ [key:string]:D1Database|R2Bucket|string };
export default {
 async fetch(request:Request,env:GymEnv){
  const id=request.headers.get('X-SongJian-OpenGym-Space');
  let spaces:Record<string,{database:string;bucket:string}>;
  try{spaces=JSON.parse(env.OPEN_GYM_SPACES as string);}catch{return new Response('Training configuration unavailable',{status:503});}
  const channel=request.headers.get('X-SongJian-Gym-Channel');
  if(channel==='identify'){
   try{const {kind,value}=await smallJSON(request);const identity=await mobileIdentity(spaces,env,kind,value);return Response.json(identity??{error:'Unauthorized'},{status:identity?200:401});}catch{return new Response('Invalid request',{status:400});}
  }
  const space=id?spaces[id]:null;
  if(!id||!space||request.headers.get('X-Private-Space')!==id)return new Response('Forbidden',{status:403});
  const db=env[space.database] as D1Database,bucket=env[space.bucket] as R2Bucket;
  if(!db?.prepare||!bucket?.get)return new Response('Training bindings unavailable',{status:503});
  const ctx={db,bucket,scope:id},rawVersion=request.headers.get('X-SongJian-Gym-Version'),version=rawVersion!==null&&/^\d+$/.test(rawVersion)?Number(rawVersion):undefined;
  try{
   if(channel==='redeem')return await redeemMobile(request,ctx,version);
   if(channel==='native')return await nativeMobile(request,ctx,version);
   if(channel)return new Response('Forbidden',{status:403});
   if(new URL(request.url).pathname.startsWith('/api/open-gym/mobile/'))return await browserMobile(request,ctx,version);
   return await handleOpenGym(request,ctx);
  }catch{return Response.json({error:'训练连接暂不可用，请保留本机记录。'},{status:400});}
 }
};
