const numbers = '一二三四五六七八九';
export function amountOf(value: string) {
 if (value === '半') return 0.5;
 if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value);
 const digit = (c: string) => c === '两' ? 2 : numbers.indexOf(c) + 1;
 const [ten, one] = value.split('十');
 return one !== undefined ? (ten ? digit(ten) : 1)*10 + (one ? digit(one) : 0) : digit(value);
}
export const quantityToken = '(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十半]{1,3})';
