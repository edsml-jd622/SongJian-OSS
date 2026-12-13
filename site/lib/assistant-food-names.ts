const unqualified=(name:string)=>name.replace(/\((?:熟重|生重|熟|生|去皮|带皮|去骨)\)$/,'');
const meatPreparationPrefix=/^(?:去皮|去骨|带皮|带骨|无骨|无皮|腌制(?:过的)?|腌|已调味|调味|熟|生|skinless|boneless|marinated|seasoned)+/;
const meatPreparationNotes=/(?:\((?:熟重|生重|熟|生|去皮|带皮|去骨|腌制|已调味|含(?:综合|混合|复合|腌制)?(?:调味料?|调料)|marinated|seasoned|skinless|boneless)\))+$/;
const meatName=(name:string)=>name.replace(meatPreparationNotes,'').replace(meatPreparationPrefix,'');
const foodFamilies = [
 {names:['鸡肉','chicken'],cut:/^(?:鸡腿(?:排|肉)?|鸡大腿肉?|鸡小腿肉?|鸡胸(?:脯)?肉?|鸡里脊|鸡翅(?:中|根|尖)?|全鸡|鸡全腿|整鸡|chickenthighs?|chickenbreasts?|chickendrumsticks?|chickenwings?)$/},
 {names:['猪肉','pork'],cut:/^(?:猪(?:里脊|梅花肉|肩肉|腿肉|排骨|瘦肉|五花肉)|里脊猪排|五花肉|pork(?:loin|tenderloin|belly|shoulder|chops?))$/},
 {names:['牛肉','beef'],cut:/^(?:牛(?:里脊|腩|腱(?:子)?(?:肉)?|排|肩肉|腿肉|肋条|肉末|肉糜)|beef(?:tenderloin|brisket|shank|ribeye)|groundbeef)$/},
];

export function relatedFoodName(requested:string,saved:string) {
 const prepared=meatName(saved);
 const family=foodFamilies.find(group=>group.names.includes(requested));
 const bareCut=foodFamilies.some(group=>group.cut.test(requested));
 return saved===requested || unqualified(saved)===requested || (bareCut && prepared===requested)
  || !!family && (family.names.includes(prepared)||family.cut.test(prepared));
}
