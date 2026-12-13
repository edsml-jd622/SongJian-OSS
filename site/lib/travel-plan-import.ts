import { newPlanDay, newPlanStop, planStop, travelPlan, type Plan, type PlanStop } from './travel-plan';

const text = (node: { querySelector(selector: string): { textContent: string | null } | null }, selector: string) => node.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const formatTime = (value: string) => value.padStart(5, '0');

export function mapLink(value: string): Pick<PlanStop, 'mapUrl' | 'point'> {
 try {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || value.length > 1200) return { mapUrl: '', point: null };
  if (!/^(?:www\.|maps\.)?google\.[a-z.]+$|^(?:www\.)?openstreetmap\.org$|^maps\.apple\.com$/i.test(url.hostname)) return { mapUrl: value, point: null };
  const location = url.searchParams.get('query') ?? url.searchParams.get('q') ?? url.searchParams.get('ll') ?? '';
  const exact = location.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
   ?? url.pathname.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (!exact) return { mapUrl: value, point: null };
  const latitude = Number(exact[1]), longitude = Number(exact[2]);
  return { mapUrl: value, point: Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null };
 } catch { return { mapUrl: '', point: null }; }
}

export function importItinerary(html: string, year: number): Plan {
 if (!Number.isInteger(year) || year < 1900 || year > 2200) throw Error('请输入有效的行程年份。');
 // Template contents remain inert. Imported markup never enters the page.
 const template = document.createElement('template');
 template.innerHTML = html;
 const root = template.content;
 root.querySelectorAll('li.stop:has(.tixrow)').forEach(element => element.setAttribute('data-import-booked', 'yes'));
 root.querySelectorAll('script, style, iframe, img, svg, video, audio, object, embed, .tixrow, .tixsec, #tickets').forEach(element => element.remove());
 const heading = root.querySelector('h1')?.cloneNode(true) as Element | undefined;
 heading?.querySelectorAll('em, small').forEach(element => element.remove());
 const title = heading?.textContent?.trim() || text(root, 'title');
 const sections = [...root.querySelectorAll('section.day')];
 if (!sections.length) throw Error('这份 HTML 中找不到可导入的逐日行程。');
 if (sections.length > 31) throw Error('一份行程最多可导入 31 天。');
 let previousMonth = 0;
 const days = sections.map(section => {
  const day = newPlanDay();
  const exactDate = section.getAttribute('data-date');
  const calendar = text(section, '.daynum').match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (calendar) {
   const month = Number(calendar[1]);
   if (previousMonth === 12 && month === 1) year++;
   previousMonth = month;
   const candidate = year + '-' + calendar[1].padStart(2, '0') + '-' + calendar[2].padStart(2, '0');
   day.date = candidate;
  }
  if (exactDate && /^\d{4}-\d{2}-\d{2}$/.test(exactDate)) day.date = exactDate;
  day.title = text(section, '.day-head h2').slice(0, 120);
  day.stay = text(section, '.day-head .base').replace(/^住\s*[·・]\s*/, '').slice(0, 500);
  day.note = text(section, '.note').slice(0, 1500);
  day.stops = [...section.querySelectorAll('li.stop')].map(node => {
   const times = [...text(node, '.time').matchAll(/\b\d{1,2}:[0-5]\d\b/g)].map(match => formatTime(match[0]));
   const dep = text(node, '.dep-n');
   const arrives = text(node, '.dep .be').match(/\b\d{1,2}:[0-5]\d\b/)?.[0];
   const links = [...node.querySelectorAll('a.mapbtn')];
   const href = (node.querySelector('.dep a.mapbtn') ?? links[0])?.getAttribute('href') ?? '';
   const extraLinks = [...new Set(links.map(link => mapLink(link.getAttribute('href') ?? '').mapUrl).filter(link => link && link !== href))].slice(0,8);
   const notes = [...node.querySelectorAll('p:not(.en)')].map(paragraph => paragraph.textContent?.replace(/\s+/g, ' ').trim()).filter(Boolean);
   if (!times.length && text(node, '.time')) notes.unshift(text(node, '.time'));
   return planStop.parse({
    ...newPlanStop(), kind: node.getAttribute('data-kind') ?? (dep ? 'transport' : 'place'), title: text(node, 'h3').slice(0, 120),
    start: times[0] ?? '', end: times[1] ?? '', arriveBy: arrives ? formatTime(arrives) : '',
    address: (dep || text(node, '.en')).slice(0, 240), ...mapLink(href),
    locked: node.hasAttribute('data-import-booked') || node.getAttribute('data-locked') === 'true', extraLinks,
    note: notes.join('\n').slice(0, 1500),
   });
  });
  return day;
 });
 const sectionText = (selector: string) => {
  const section = root.querySelector(selector);
  return [...(section?.querySelectorAll('li, tr, p') ?? [])]
   .map(row => row.textContent?.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 2000);
 };
 return travelPlan.parse({ title: title.slice(0, 120), days, budget: sectionText('#budget'), reminders: sectionText('#tips') });
}
