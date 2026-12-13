// Only same-origin image IDs are eligible; never rewrite remote or original URLs.
export const photoWidths = [240, 480, 800, 1280, 1600] as const;
export function photoSource(src: string, width: number) {
 if (!/^\/api\/images\/[a-f0-9-]{36}$/i.test(src)) return src;
 return src + '?width=' + width;
}
export function photoSources(src: string) {
 return /^\/api\/images\/[a-f0-9-]{36}$/i.test(src) ? photoWidths.map(width => `${photoSource(src, width)} ${width}w`).join(', ') : undefined;
}
