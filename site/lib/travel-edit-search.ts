export function separateTravelSearch(request: string) {
 const split = request.match(/^([\s\S]*?)(?:[;；。\n]\s*公开查询\s*[:：]\s*([^\n]+)|(?:[;；。\n]\s*)?(?:请)?(?:联网|上网)查(?:询|证)?\s*[「“]([^」”\n]+)[」”]\s*[。！!?？]?)$/);
 const query = (split?.[2] ?? split?.[3])?.trim();
 return query && split?.[1].trim() ? { edit: split[1].trim(), query } : undefined;
}

export function isPublicTravelSearch(query: string) {
 return query.length <= 160 && /^[\p{L}\p{N} \t\p{Pd}、，。·（）()'’&]+$/u.test(query)
  && !/我的|私人|住址|电话|手机|邮箱|护照|证件|订单|票号|确认码|预订号|\b(?:pnr|passport|email|my|private)\b|\d{6,}/i.test(query);
}
