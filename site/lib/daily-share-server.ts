import {env} from '@/lib/space-env';
import {cache} from 'react';
import type {LifeRecord} from './record';
import {dailySnapshotSchema,makeDailySnapshot,shareHash,shareId,type ShareSelection} from './daily-share';
import { siteOrigin } from './site-origin';

export const shareUrl = (id: string) => new URL('/share/' + shareId.parse(id), siteOrigin()).href;
export const shareJson=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'}});
export async function dailyShareRecords(date:string){
 if(!env.DB)throw Error('数据库不可用');
 const rows=await env.DB.prepare(`SELECT r.id,r.kind,r.title,r.date,r.status,r.detail,r.image_id AS imageId,r.published,r.created_at AS createdAt FROM records r
 WHERE r.date=? AND r.kind IN ('meal','fitness') AND r.status='已完成'
 AND NOT EXISTS(SELECT 1 FROM analysis_jobs j WHERE j.id=r.id AND j.state IN ('queued','processing')) ORDER BY r.created_at,r.id LIMIT 201`).bind(date).all<LifeRecord>();
 if(rows.results.length>200)throw Error('当天记录过多，请先整理记录。');
 return rows.results;
}
export async function previewDailyShare(selection:ShareSelection){
 const normalized={date:selection.date,recordIds:[...selection.recordIds].sort(),details:selection.details};
 const snapshot=makeDailySnapshot(await dailyShareRecords(selection.date),normalized);
 const raw=JSON.stringify(snapshot);
 if(new TextEncoder().encode(raw).byteLength>120000)throw Error('分享内容过长，请减少记录或关闭明细。');
 return {snapshot,expected:await shareHash({selection:normalized,snapshot})};
}
type ShareRow={id:string;snapshot:string;created_at:string;expires_at:string|null;revoked_at:string|null};
export const readSharedDay=cache(async(id:string)=>{
 if(!shareId.safeParse(id).success||!env.DB)return null;
 const row=await env.DB.prepare('SELECT id,snapshot,created_at,expires_at,revoked_at FROM daily_shares WHERE id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)').bind(id,new Date().toISOString()).first<ShareRow>();
 if(!row)return null;
 let value;try{value=JSON.parse(row.snapshot);}catch{return null;}
 const parsed=dailySnapshotSchema.safeParse(value);
 return parsed.success?{snapshot:parsed.data,createdAt:row.created_at,expiresAt:row.expires_at}:null;
});
