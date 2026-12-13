import { env } from '@/lib/space-env';

// An OCR-only credential cannot authorize meal AI, photo or archive actions.
export async function authorizeFoodLabelBridge(request: Request) {
 const expected=env.FOOD_LABEL_TOKEN_SHA256;
 if(!expected)return Response.json({error:'营养识别电脑尚未配置。'},{status:503});
 const token=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
 if(!token)return Response.json({error:'识别凭据无效。'},{status:403});
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const hex=[...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
 let diff=hex.length^expected.length;
 for(let i=0;i<hex.length;i++)diff|=hex.charCodeAt(i)^(expected.charCodeAt(i)||0);
 return diff?Response.json({error:'识别凭据无效。'},{status:403}):null;
}
