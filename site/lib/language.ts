import english from './language-en.json';

export type Language = 'zh-CN' | 'en';
const dictionary: Readonly<Record<string, string>> = english;

export function languageFromQuery(search: string): Language | null {
 const value = new URLSearchParams(search).get('language')?.toLowerCase();
 if (value === 'en') return 'en';
 if (value === 'zh' || value === 'zh-cn' || value === 'cn') return 'zh-CN';
 return null;
}

export function resolveLanguage(search: string, saved: string | null): Language {
 return languageFromQuery(search) ?? (saved === 'en' ? 'en' : 'zh-CN');
}

export function urlWithLanguage(href: string, language: Language): string {
 const url = new URL(href);
 url.searchParams.set('language', language === 'en' ? 'EN' : 'ZH');
 return url.pathname + url.search + url.hash;
}

export function translate(text: string, language: Language): string {
 if (language !== 'en' || !text) return text;
 const direct = Object.hasOwn(dictionary, text) ? dictionary[text] : undefined;
 if (direct !== undefined) return direct;
 // Only declared interface templates can interpolate dynamic values.
 for (const [source, target] of templates) {
  const match = source.exec(text);
  if (match) return target.replace(/\{(\d+)\}/g, (_, index: string) => match[Number(index) + 1] ?? '');
 }
 return text;
}

export function confirmInterface(message: string): boolean {
 return window.confirm(translate(message, document.documentElement.lang === 'en' ? 'en' : 'zh-CN'));
}

const templates: [RegExp, string][] = [
 [/^(\d+)月(\d+)日$/, '{0}/{1}'],
 [/^剩余 ([\d,.]+) kcal$/, '{0} kcal remaining'],
 [/^超出 ([\d,.]+) kcal$/, '{0} kcal over goal'],
 [/^剩余 ([\d,.]+)$/, '{0} remaining'],
 [/^超出 ([\d,.]+)$/, '{0} over goal'],
 [/^([\d,.]+) kcal · (\d+) 种食物$/, '{0} kcal · {1} foods'],
 [/^(\d+) 餐营养尚未完整，暂未计入$/, '{0} meals with incomplete nutrition are excluded'],
 [/^加餐 · (\d+)$/, 'Snack · {0}'],
 [/^(\d+)年(\d+)月$/, '{0} / {1}'],
 [/^(\d+)年$/, '{0}'],
 [/^(\d+)月$/, 'Month {0}'],
 [/^(\d+)月 · 日均$/, 'Month {0} · daily average'],
 [/^(.*) — (.*) · (\d+)个月有记录$/, '{0} — {1} · {2} recorded months'],
 [/^(.*) — (.*) · (\d+)天有记录$/, '{0} — {1} · {2} recorded days'],
 [/^(\d+) 次训练待补录消耗$/, '{0} workouts need energy values'],
 [/^((?:[\d,.]+ kcal · )?)蛋白质 ([\d,.]+)g · 碳水 ([\d,.]+)g · 脂肪 ([\d,.]+)g$/, '{0}Protein {1}g · Carbs {2}g · Fat {3}g'],
 [/^ · (\d+)–(\d+) 次$/, ' · {0}–{1} reps'],
 [/^(\d+) 分钟$/, '{0} minutes'],
 [/^删除“(.*)”？此操作无法撤销。$/, 'Delete “{0}”? This cannot be undone.'],
 [/^将“(.*)”移出食物库？历史餐食会保留。$/, 'Remove “{0}” from the food library? Past meals will be preserved.'],
 [/^删除“(.*)”套餐？已记录的餐食会保留。$/, 'Delete preset “{0}”? Recorded meals will be preserved.'],
 [/^撤销“(.*)”的健康上传权限？已保存的数据会保留。$/, 'Revoke health upload access for “{0}”? Saved data will be preserved.'],
 [/^(\d+) 条时间待核实；$/, '{0} unverified timestamps; '],
 [/^(\d+) 条单位缺失；$/, '{0} missing units; '],
 [/^(\d+) 条来源缺失；$/, '{0} missing sources; '],
 [/^(\d+) 条结束时间缺失；$/, '{0} missing end times; '],
 [/^休息 (.*)$/, 'Rest {0}'],
 [/^已添加 (\d+) 项食物$/, 'Added {0} foods'],
 [/^已加入“(.*)”$/, 'Added “{0}”'],
 [/^编辑(.*)$/, 'Edit {0}'],
 [/^(.*)静态示意$/, '{0} illustration'],
 [/^(\d+) 个摄影系列$/, '{0} photography series'],
 [/^找到 (\d+) 条记录$/, '{0} records found'],
 [/^正在上传 (\d+) \/ (\d+)$/, 'Uploading {0} / {1}'],
 [/^第 (\d+) \/ (\d+) 页$/, 'Page {0} / {1}'],
 [/^查看作品：(.*)$/, 'View photograph: {0}'],
 [/^跳到作品：(.*)$/, 'Go to photograph: {0}'],
 [/^移出食物库：(.*)$/, 'Remove from food library: {0}'],
 [/^删除套餐：(.*)$/, 'Delete meal preset: {0}'],
 [/^上移专辑：(.*)$/, 'Move album up: {0}'],
 [/^下移专辑：(.*)$/, 'Move album down: {0}'],
 [/^上移照片(\d+)$/, 'Move photo {0} up'],
 [/^下移照片(\d+)$/, 'Move photo {0} down'],
 [/^删除照片(\d+)$/, 'Delete photo {0}'],
 [/^移动照片(\d+)到专辑$/, 'Move photo {0} to album'],
 [/^照片(\d+)$/, 'Photo {0}'],
 [/^餐食照片 (\d+)$/, 'Meal photo {0}'],
 [/^移除照片 (\d+)$/, 'Remove photo {0}'],
 [/^食物 (\d+) 名称$/, 'Food {0} name'],
 [/^移除 (.*)$/, 'Remove {0}'],
 [/^收藏 (.*)$/, 'Save {0}'],
 [/^取消收藏 (.*)$/, 'Unsave {0}'],
 [/^新增饮食记录$/, 'Add meal record'],
 [/^新增训练记录$/, 'Add workout record'],
 [/^新增学习记录$/, 'Add study record'],
 [/^新增摄影记录$/, 'Add photography record'],
 [/^新增健身记录$/, 'Add workout record'],
 [/^新增书籍记录$/, 'Add book record'],
 [/^新增电影记录$/, 'Add film record'],
];
