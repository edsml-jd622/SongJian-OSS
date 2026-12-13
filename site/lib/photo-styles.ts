export const photoStyles = {
 watercolor: { label:'水彩手绘', prompt:'delicate watercolor on textured paper, transparent washes and soft hand-painted edges' },
 illustration: { label:'杂志插画', prompt:'modern editorial illustration, refined shapes, structured color blocks and restrained paper texture' },
 pencil: { label:'彩铅素描', prompt:'colored pencil sketch on warm off-white paper, fine strokes and subtle cross-hatching' },
} as const;

export type PhotoStyle = keyof typeof photoStyles;

export function isPhotoStyle(value: string): value is PhotoStyle {
 return Object.hasOwn(photoStyles,value);
}
