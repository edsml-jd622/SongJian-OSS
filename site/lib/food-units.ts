const aliases: Record<string, string> = {
 克:'g', 公克:'g', 千克:'kg', 公斤:'kg', 毫克:'mg', 毫升:'ml', 升:'l', 枚:'个',
};
const scales: Record<string, { dimension: string; scale: number }> = {
 mg:{dimension:'mass',scale:0.001}, g:{dimension:'mass',scale:1}, kg:{dimension:'mass',scale:1000},
 ml:{dimension:'volume',scale:1}, l:{dimension:'volume',scale:1000},
};
export const foodUnitToken = (unit: string) => unit.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,'');
export function canonicalFoodUnit(unit: string) {
 const key = foodUnitToken(unit);
 return Object.hasOwn(aliases,key) ? aliases[key] : key;
}

type UnitBasis = { basis: { unit: string }; conversions?: { unit: string; basisQuantity: number }[] };

export function standardFoodFactor(from: string, to: string): number | undefined {
 const left = canonicalFoodUnit(from), right = canonicalFoodUnit(to);
 if (!left || !right) return undefined;
 if (left === right) return 1;
 const a = Object.hasOwn(scales,left) ? scales[left] : undefined;
 const b = Object.hasOwn(scales,right) ? scales[right] : undefined;
 return a && b && a.dimension === b.dimension ? a.scale / b.scale : undefined;
}

export function foodUnitFactor(food: UnitBasis, unit: string): number | undefined {
 const standard = standardFoodFactor(unit, food.basis.unit);
 if (standard !== undefined) return standard;
 const direct = food.conversions?.find(conversion => canonicalFoodUnit(conversion.unit) === canonicalFoodUnit(unit));
 if (direct) return direct.basisQuantity;
 for (const conversion of food.conversions ?? []) {
  const indirect = standardFoodFactor(unit, conversion.unit);
  if (indirect !== undefined) return indirect * conversion.basisQuantity;
 }
 // Keep explicitly configured units, including historical 斤/两 definitions, authoritative.
 const traditional=(u:string)=>u==='斤'?500:u==='两'?50:undefined;
 const mass=(u:string)=>traditional(u)??standardFoodFactor(u,'g');
 const a=mass(unit),b=mass(food.basis.unit);
 if(a && b)return a/b;
 if(a)for(const c of food.conversions??[]){
  const grams=mass(c.unit);
  if(grams)return c.basisQuantity*a/grams;
 }
 return undefined;
}

export function portionUnits(food:UnitBasis){
 const units=[food.basis.unit,...(food.conversions??[]).map(c=>c.unit)];
 for(const u of ['g','kg','两','斤','ml','l']){
  if(foodUnitFactor(food,u)&&!units.some(x=>canonicalFoodUnit(x)===canonicalFoodUnit(u)))units.push(u);
 }
 return units;
}

export function convertFoodQuantity(food: UnitBasis, quantity: number, from: string, to: string) {
 const fromFactor = foodUnitFactor(food, from), toFactor = foodUnitFactor(food, to);
 return fromFactor !== undefined && toFactor !== undefined ? quantity * fromFactor / toFactor : NaN;
}

export function displayFoodQuantity(value: number) {
 return String(Number(value.toPrecision(10)));
}
