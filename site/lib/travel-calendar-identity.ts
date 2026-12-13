export async function travelIdentity(scope: string, resource: string, item: string) {
 const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope+'/'+resource+'/'+item))).slice(0,16);
 bytes[6]=bytes[6]&15|64;
 bytes[8]=bytes[8]&63|128;
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
 return hex.replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
}
export const travelCalendarId=(trip:string,stop:string)=>travelIdentity('schedule/travel',trip,stop);
