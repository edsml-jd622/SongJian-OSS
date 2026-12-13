import { authorize } from '@/lib/owner';
import { catalogOrigin, normalizeCatalogItem, type CatalogCategory } from '@/lib/media-library';

export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const kinds:Record<string,CatalogCategory[]>={book:['book'],movie:['movie','tv'],music:['music'],game:['game']};

async function search(category: CatalogCategory, query: string) {
 const url = new URL('/api/catalog/search',catalogOrigin);
 url.search=new URLSearchParams({category,query}).toString();
 const response=await fetch(url,{headers:{Accept:'application/json','Accept-Language':'zh-CN,zh;q=0.9,en;q=0.5'},redirect:'manual',signal:AbortSignal.timeout(6500)});
 if (!response.ok) throw Error('目录服务暂不可用');
 const {data}=await response.json() as {data?:unknown};
 if (!Array.isArray(data)) throw Error('无法读取目录结果');
 return data.slice(0,12).flatMap(value=>{
  const item=normalizeCatalogItem(value,category);
  return item?[item]:[];
 });
}

export async function GET(request: Request) {
 const denied=await authorize(request); if(denied)return denied;
 const params=new URL(request.url).searchParams;
 const query=(params.get('q')??'').trim();
 const kind=params.get('kind')??'';
 if (!Object.hasOwn(kinds,kind) || !query || query.length>100) return json({error:'请输入 1 到 100 个字符的作品名称。'},400);
 const results=await Promise.allSettled(kinds[kind].map(category=>search(category,query)));
 if (results.every(result=>result.status==='rejected')) return json({error:'NeoDB 暂时无法搜索，可以手动添加。'},502);
 const lists=results.map(result=>result.status==='fulfilled'?result.value:[]);
 // Interleave film and series results so exact series matches stay near the top.
 const items=Array.from({length:Math.max(...lists.map(list=>list.length))},(_,i)=>lists.flatMap(list=>list[i]?[list[i]]:[])).flat();
 return json({items,partial:results.some(result=>result.status==='rejected')});
}
