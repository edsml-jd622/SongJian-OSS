import type { AssistantSource } from '@/lib/private-assistant';
import { deviceToday } from '@/lib/meal-diary';
import { financeMonth } from '@/lib/finance';
import { organizerPromptQuestions } from '@/lib/organizer-assistant-prompts';
import { BookOpen, Box, CalendarDays, Camera, ChartNoAxesCombined, Dumbbell, History, MapPinned, NotebookPen, PawPrint, Repeat, Utensils, Wallet, type LucideIcon } from 'lucide-react';

type Prompt = { title: string; question: string; icon: LucideIcon };
type Usage = { question: string; context: string; count: number; lastUsed: number };

const intake = { title: '每日摄入目标', question: '结合近 14 天饮食和体重趋势，帮我评估每日热量与三大营养素目标。', icon: Utensils };
const weight = { title: '体重趋势', question: '最近14天我的体重变化如何？', icon: ChartNoAxesCombined };
const finance = { title: '本月收支', question: '这个月的收支情况如何？', icon: Wallet };
const media = { title: '文娱回顾', question: '上个月我看了哪些电影？', icon: BookOpen };
const warranty = { title: '物品保修', question: '我的物品有哪些保修快到期？', icon: Box };
const upcoming = { title: '近期简报', question: '接下来 7 天有哪些日程、待办和订阅续费？', icon: CalendarDays };
const currentTravelPrompts: Prompt[] = [
 { title:'当天路线', question:'这一天怎么走？', icon:MapPinned },
 { title:'全程换乘', question:'哪天换乘最紧？', icon:CalendarDays },
];
const prompts: Record<string, Prompt[]> = {
 overview: [{ title: '规划旅行', question: '帮我规划一份 7 天旅行行程。', icon: MapPinned }, upcoming, intake, finance],
 meal: [intake, { title: '记录餐食', question: '帮我记录一餐', icon: Utensils }, { title: '今天的摄入', question: '今天记录的热量、蛋白质、碳水和脂肪一共有多少？', icon: Utensils }, weight],
 'meal:statistics': [intake, weight, { title: '近两周摄入', question: '总结最近14天的饮食记录和摄入。', icon: Utensils }],
 'meal:calendar': [{ title: '本月饮食', question: '这个月的饮食记录有哪些规律？', icon: CalendarDays }, intake, weight],
 'meal:foods': [{title:'收藏食物',question:'帮我在食物库添加一项常吃食物。',icon:Utensils}, { title: '常吃食物', question: '我的食物库里有哪些高蛋白食物？', icon: Utensils }, { title: '收藏套餐', question: '我收藏了哪些常吃套餐？', icon: Utensils }, intake],
 fitness: [{ title: '制定训练计划', question: '结合我的训练记录，帮我制定健身计划。', icon: Dumbbell }, weight, { title: '训练回顾', question: '总结我本周的训练。', icon: Dumbbell }, intake],
 health: [{ title: '睡眠趋势', question: '最近7天我的睡眠变化如何？', icon: ChartNoAxesCombined }, weight, intake],
 finance: [finance, {title:'记一笔支出',question:'记账：昨天午餐 CNY 28.50，分类：餐饮',icon:Wallet}, { title: '上月支出', question: '上个月记账中哪些支出类别最多？', icon: Wallet }],
 subscriptions: [{title:'新增订阅',question:'帮我添加一个订阅。',icon:Repeat}, { title: '即将续费', question: '接下来 7 天有哪些订阅要续费？', icon: Repeat }, { title: '订阅费用', question: '我的订阅预计每年需要多少钱？', icon: Repeat }],
 library: [{title:'记录作品',question:'帮我记录一部看完的电影。',icon:BookOpen}, media, { title: '阅读回顾', question: '最近14天我读了哪些书？', icon: BookOpen }],
 journal: [{title:'写日记',question:'帮我写一篇今天的日记。',icon:NotebookPen}, { title: '日记回顾', question: '本周日记里有哪些反复提到的主题？', icon: NotebookPen }, { title: '上周日记', question: '总结一下我上周的日记。', icon: NotebookPen }],
 possessions: [{title:'登记物品',question:'帮我在物品账本添加一件物品。',icon:Box}, warranty, { title: '近期购买', question: '这个月我在物品账本里记录了哪些购买？', icon: Box }],
 photo: [{title:'创建私人专辑',question:'帮我创建一个摄影专辑。',icon:Camera}, { title: '近期作品', question: '最近14天我记录了哪些摄影作品？', icon: Camera }, { title: '作品主题', question: '我的摄影作品常用哪些标签？', icon: Camera }],
 travel: [{ title: '规划多日行程', question: '帮我生成一份多日旅行行程。', icon: MapPinned }, { title: '旅行足迹', question: organizerPromptQuestions.travel, icon: MapPinned }],
 pets: [{title:'登记宠物照护',question:'帮我记录一次宠物驱虫。',icon:PawPrint}, { title: '宠物照护', question: organizerPromptQuestions.pets, icon: PawPrint }],
 schedule: [{ title: '近期日程', question: organizerPromptQuestions.schedule, icon: CalendarDays },
  { title:'新增日程',question:'新增日程：明天下午3点到4点，项目讨论',icon:CalendarDays },
  { title:'新增待办',question:'新增待办：买咖啡豆',icon:CalendarDays }],
};

export function assistantContext() {
 const workspace = document.querySelector<HTMLElement>('.space-shell[data-section]');
 const section = workspace?.dataset.section;
 if (location.pathname === '/space/health') return 'health';
 const mealTab = workspace?.dataset.mealTab;
 return section === 'meal' && mealTab && mealTab !== 'diary' ? 'meal:' + mealTab : section ?? 'overview';
}

const storageKey = (scope: string) => 'songjian:assistant-questions:v1:' + scope;
const normalized = (question: string) => question.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');
function usage(scope: string): Usage[] {
 try {
  const stored: unknown = JSON.parse(localStorage.getItem(storageKey(scope)) ?? '[]');
  return Array.isArray(stored) ? stored.filter(row => row && typeof row.question === 'string' &&
   row.question.length <= 120 && typeof row.context === 'string' &&
   Number.isSafeInteger(row.count) && row.count > 0 && row.lastUsed > Date.now() - 90 * 86400000) : [];
 } catch { return []; }
}

export function rememberAssistantQuestion(scope: string, context: string, input: string) {
 const question = input.trim().replace(/\s+/g, ' ');
 const key = normalized(question);
 if (question.length > 120 || key.length < 5) return;
 try {
  const rows = usage(scope);
  const existing = rows.find(row => normalized(row.question) === key);
  const updated = { question, context, count: Math.min((existing?.count ?? 0) + 1, 1000), lastUsed: Date.now() };
  localStorage.setItem(storageKey(scope), JSON.stringify([updated, ...rows.filter(row => row !== existing)].slice(0, 30)));
 } catch { /* Personal suggestions are optional if browser storage is unavailable. */ }
}

export function assistantFollowUps(sources: AssistantSource[], asked: string[]) {
 const contexts = new Set(sources.map(source => {
  const path = new URL(source.href, location.origin);
  const section = path.searchParams.get('section');
  if (section === 'travel' && (path.searchParams.has('trip') || path.searchParams.has('travelDraft'))) return 'current-trip';
  return path.pathname === '/space/health' ? 'health' : section ?? '';
 }));
 const seen = new Set(asked.map(normalized));
 return [...contexts].flatMap(context => context === 'current-trip' ? currentTravelPrompts : prompts[context] ?? []).filter(prompt => {
  const key = normalized(prompt.question);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
 }).slice(0, 2);
}

export function readAssistantPrompts(scope: string, context: string): Prompt[] {
 const day = context === 'meal' ? document.querySelector<HTMLElement>('[data-meal-date]')?.dataset.mealDate : undefined;
 const readingTrip = context === 'travel' && document.querySelector('.travel-planner[data-travel-id]');
 const selected = readingTrip ? [...currentTravelPrompts, ...prompts.travel] : prompts[context] ?? prompts[context.split(':')[0]] ?? [];
 const month = context === 'finance' ? financeMonth.safeParse(new URLSearchParams(location.search).get('financeMonth')).data : undefined;
 const today = deviceToday();
 const local = selected.map(prompt => {
  if (day && day !== today && prompt.title === '今天的摄入') {
   return { ...prompt, title: '当天摄入', question: prompt.question.replace('今天', day + ' 当天') };
  }
  if (prompt === finance && month && month !== today.slice(0, 7)) {
   return { ...prompt, title: '所选月份收支', question: month + ' 的收支情况如何？' };
  }
  return prompt;
 });
 const frequently = usage(scope).filter(row => row.count >= 2)
  .sort((a, b) => Number(b.context === context) - Number(a.context === context) || b.count - a.count || b.lastUsed - a.lastUsed);
 const first = frequently.find(row => !local.some(prompt => normalized(prompt.question) === normalized(row.question)));
 const choices = [...local.slice(0, first ? 3 : 4), ...(first ? [{ title: '常问', question: first.question, icon: History }] : []), ...prompts.overview];
 const seen = new Set<string>();
 return choices.filter(({ question }) => {
  const key = normalized(question);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
 }).slice(0, 4);
}
