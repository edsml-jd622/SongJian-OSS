import type { Action } from './training';
import artwork from './workout-guide-data.json';
export { artwork };
export const bodyParts = ['胸部','背部','肩部','二头','三头','腿部','臀部','小腿','腹部','前臂','颈部','核心稳定','有氧','热身','拉伸','其他'] as const;
export const equipmentTypes = ['杠铃','哑铃','壶铃','绳索','固定器械','史密斯机','弹力带','自重','其他'] as const;
export const defaultArtwork: Record<string,string> = {'辅助引体向上':'assisted-pull-up','器械划船':'machine-row','反向蝴蝶机':'reverse-pec-deck','窄距高位下拉':'close-grip-lat-pulldown','哈克深蹲':'hack-squat','腿屈伸':'leg-extension','髋内收（夹腿）':'hip-adduction-machine','悬垂举腿':'hanging-leg-raise','哑铃卧推':'dumbbell-bench-press','杠铃卧推':'bench-press','俯卧撑':'push-up'};
export function artworkFor(a: Action) { const slug=a.illustration === undefined ? defaultArtwork[a.name] : a.illustration;return artwork.find(x=>x.slug===slug); }
export function bodyFor(a: Action): string {
 if(a.bodyPart)return a.bodyPart;
 if(a.type!=='strength')return '有氧';
 const s=a.name+' '+a.muscle;
 if(/二头/.test(s))return '二头';if(/三头/.test(s))return '三头';
 if(/小腿/.test(s))return '小腿';if(/前臂/.test(s))return '前臂';
 if(/肩|后束|三角/.test(s))return '肩部';if(/腹|举腿/.test(s))return '腹部';
 if(/胸|卧推/.test(s))return '胸部';if(/背|划船|下拉|引体/.test(s))return '背部';
 if(/臀/.test(s))return '臀部';if(/腿|深蹲|髋内收/.test(s))return '腿部';
 if(/拉伸/.test(s))return '拉伸';if(/热身/.test(s))return '热身';return '其他';
}
export function equipmentFor(a: Action): string {
 if(a.equipmentType)return a.equipmentType;
 const s=a.name+' '+a.equipment;
 for(const k of ['史密斯机','弹力带','壶铃','哑铃','杠铃'] as const)if(s.includes(k.replace('机','')))return k;
 if(/绳索|高位下拉/.test(s))return '绳索';
 if(a.measure==='bodyweight')return '自重';
 if(/器械|蝴蝶|哈克|腿屈伸|腿弯举|夹腿/.test(s)||a.measure==='assisted')return '固定器械';
 return '其他';
}
