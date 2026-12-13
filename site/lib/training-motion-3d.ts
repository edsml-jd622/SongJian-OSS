import type { Action } from './training';
export type TrainingMotion = { slug: string; name: string; muscles: string; base: string; video: string; model: string };
const definitions = [
 ['assisted-pull-up','辅助引体向上','背阔肌'],
 ['seated-cable-row','坐姿划船（绳索示意）','背阔肌、背部中部'],
 ['machine-row','器械划船（分动式胸托）','背阔肌、背部中部'],
 ['seated-dip','坐姿臂屈伸（器械）','肱三头肌'],
 ['reverse-pec-deck','反向蝴蝶机','三角肌后束'],
 ['machine-biceps-curl','器械二头弯举（坐姿）','肱二头肌'],
 ['machine-triceps-press','器械三头下压（坐姿）','肱三头肌'],
 ['close-grip-pulldown','窄距高位下拉','背阔肌'],
 ['hack-squat','哈克深蹲','股四头肌'],
 ['leg-extension','腿屈伸','股四头肌'],
 ['seated-leg-curl','腿弯举（坐姿）','腘绳肌'],
 ['hip-adduction','髋内收（夹腿）','大腿内收肌群'],
 ['hanging-leg-raise','悬垂举腿','腹直肌区域'],
 ['bench-press','杠铃卧推','胸大肌'],
 ['lying-leg-curl','俯卧腿弯举','腘绳肌'],
 ['push-up','俯卧撑','胸大肌、肱三头肌'],
 ['barbell-row','杠铃划船','背阔肌、背部中部'],
 ['lat-pulldown','高位下拉','背阔肌'],
 ['bicep-curl','哑铃弯举','肱二头肌'],
 ['seated-dumbbell-press','坐姿哑铃肩推','三角肌'],
 ['cable-fly','绳索夹胸','胸大肌'],
 ['running','跑步','腿部肌群'],
 ['stairs','爬楼','股四头肌、臀部'],
] as const;
export const trainingMotions: TrainingMotion[] = [
 {slug:'dumbbell-bench-press',name:'哑铃卧推',muscles:'胸大肌',base:'/training/bench-press-3d',video:'bench-press.mp4',model:'bench-press.glb'},
 ...definitions.map(([slug,name,muscles])=>({slug,name,muscles,base:`/training/models3d/${slug}`,video:'motion.mp4',model:'model.glb'})),
];
const byName: Record<string,string> = {'哑铃卧推':'dumbbell-bench-press','辅助引体向上':'assisted-pull-up','坐姿划船':'seated-cable-row','坐姿绳索划船':'seated-cable-row','器械划船':'machine-row','反向蝴蝶机':'reverse-pec-deck','器械二头弯举':'machine-biceps-curl','器械三头下压':'machine-triceps-press','器械三头':'machine-triceps-press','窄距高位下拉':'close-grip-pulldown','哈克深蹲':'hack-squat','腿屈伸':'leg-extension','腿弯举':'seated-leg-curl','坐姿腿弯举':'seated-leg-curl','髋内收（夹腿）':'hip-adduction','悬垂举腿':'hanging-leg-raise'};
const byArtwork: Record<string,string> = {'dumbbell-bench-press':'dumbbell-bench-press','assisted-pull-up':'assisted-pull-up','seated-row':'seated-cable-row','machine-row':'machine-row','reverse-pec-deck':'reverse-pec-deck','preacher-curl':'machine-biceps-curl','close-grip-lat-pulldown':'close-grip-pulldown','hack-squat':'hack-squat','leg-extension':'leg-extension','seated-leg-curl':'seated-leg-curl','hip-adduction-machine':'hip-adduction','hanging-leg-raise':'hanging-leg-raise'};
Object.assign(byName, {
 '坐姿臂屈伸（器械）':'seated-dip','坐姿臂屈伸':'seated-dip','坐姿双杠臂屈伸':'seated-dip','器械划船（分动式胸托）':'machine-row',
 '杠铃卧推':'bench-press','俯卧腿弯举':'lying-leg-curl','俯卧撑':'push-up','杠铃划船':'barbell-row',
 '高位下拉':'lat-pulldown','哑铃弯举':'bicep-curl','坐姿哑铃肩推':'seated-dumbbell-press','绳索夹胸':'cable-fly',
 '跑步':'running','爬楼':'stairs','器械牧师凳弯举':'machine-biceps-curl',
});
for (const slug of ['bench-press','lying-leg-curl','push-up','barbell-row','lat-pulldown','bicep-curl','seated-dumbbell-press','cable-fly','running','stairs','seated-dip']) byArtwork[slug]=slug;
export function motionFor(action: Action) {
 if(action.illustration==='')return undefined;
 const slug=action.illustration?.startsWith('model-')?action.illustration.slice(6):action.illustration!==undefined?byArtwork[action.illustration]:byName[action.name];
 return trainingMotions.find(m=>m.slug===slug);
}
