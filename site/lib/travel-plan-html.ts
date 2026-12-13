import { transferBuffer, transitConnectionLabel, transitConnections, transitTime, verifiedTransit } from './travel-transit';
import { planKinds, planTimeNotes, travelPlan, type Plan, type PlanStop } from './travel-plan';

import type { PrivateFile } from './private-files';

type Ticket = Pick<PrivateFile, 'id' | 'stop' | 'name'> & { preview?: { mime: string; base64: string } };
type Tickets = { origin: string; trip: string; files: Ticket[] };

export function travelTicketUrl(trip: string, file: string, origin: string) {
 return new URL('/api/travel/attachments?' + new URLSearchParams({ trip, file, inline: '1' }), origin).href;
}

function ticketLinks(tickets: Tickets | undefined, files: Ticket[]) {
 if (!tickets || !files.length || !/^https?:$/.test(new URL(tickets.origin).protocol)) return '';
 return '<ul aria-label="票券">' + files.map(file => '<li>' + (file.preview
  ? '<button type="button" class="mapbtn" data-ticket="' + html(file.id) + '" aria-haspopup="dialog">' + html(file.name) + '</button>'
  : '<a target="_blank" rel="noopener noreferrer" href="' + html(travelTicketUrl(tickets.trip, file.id, tickets.origin)) + '">' + html(file.name) + '</a>')
  + '</li>').join('') + '</ul>';
}

const html = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
const paragraph = (value: string, className = '') => value ? '<p class="' + className + '">' + html(value) + '</p>' : '';
const section = (id: string, title: string, value: string) => value ? '<section class="panel" id="' + id + '"><h2>' + title + '</h2>' + paragraph(value) + '</section>' : '';
const css = `
:root{color-scheme:light;--ink:#122f32;--muted:#506769;--line:#d8e4de;--paper:#fbfcf8;--accent:#216857}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#eef4ef;color:var(--ink);font:16px/1.65 system-ui,sans-serif}
main{max-width:960px;margin:auto;padding:clamp(14px,5vw,48px)}h1,h2,h3,p{margin:0}a{color:var(--accent)}p{white-space:pre-wrap;overflow-wrap:anywhere}
.hero{border-radius:26px;background:#153e3c;color:#fff;padding:clamp(24px,7vw,68px);margin-bottom:18px}
.hero h1{font-size:clamp(32px,7vw,56px);line-height:1.15;overflow-wrap:anywhere}.hero p{margin-top:14px;color:#d5e9df}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 20px}nav a,.mapbtn{display:inline-flex;align-items:center;min-height:44px;padding:7px 12px;border-radius:10px;background:var(--paper);border:1px solid var(--line);text-decoration:none}
.day,.panel{background:var(--paper);border:1px solid var(--line);border-radius:20px;padding:clamp(15px,4vw,30px);margin-bottom:16px;scroll-margin-top:15px}
.day-head{display:flex;justify-content:space-between;gap:8px 18px;align-items:baseline;flex-wrap:wrap;margin-bottom:12px}
.daynum,.type{font-weight:650;color:var(--accent)}.base,.detail,.time,.en,.dep,.checks{color:var(--muted)}
.timeline{padding:0;list-style:none;margin:14px 0}.stop{display:grid;grid-template-columns:minmax(86px,auto) minmax(0,1fr);gap:4px 17px;padding:14px 0;border-top:1px solid var(--line);break-inside:avoid}
.stop h3{font-size:1.02rem;line-height:1.4}.stop p,.checks,.detail{font-size:.92rem}.type{font-size:.78rem}.maps{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.transit-detail{margin:6px 0 10px;padding-inline-start:20px;color:var(--muted);font-size:.9rem}.transit-risk{color:#874516;font-weight:650}
.note{margin-bottom:14px}.panel h2{margin-bottom:8px}.checks{padding-left:20px}
.mapbtn:is(button){font:inherit;color:var(--accent);cursor:pointer;text-align:start}
.ticket-dialog{width:min(92vw,840px);height:min(84dvh,900px);padding:0;border:1px solid var(--line);border-radius:15px;background:var(--paper);color:var(--ink)}
.ticket-dialog::backdrop{background:#122f32a0}
.ticket-dialog[open]{display:grid;grid-template-rows:auto minmax(0,1fr)}
.ticket-head{display:flex;align-items:center;gap:10px 18px;flex-wrap:wrap;justify-content:space-between;padding:12px;border-bottom:1px solid var(--line)}
.ticket-head h2{flex:1;min-width:120px;font-size:1rem;overflow-wrap:anywhere}
.ticket-content{min-height:0;overflow:auto;overscroll-behavior:contain}
.ticket-content img{display:block;max-width:100%;height:auto;margin:auto}
.ticket-content iframe{display:block;border:0;width:100%;height:100%}
@media(max-width:470px){.stop{grid-template-columns:1fr}.hero{border-radius:18px}.day,.panel{border-radius:15px}}
@media print{body{background:white}main{max-width:none;padding:0}.hero{color:black;background:white;padding:0}nav,.maps{display:none}.hero p{color:#444}}
`;

const previewMimes = new Set(['application/pdf','image/jpeg','image/png','image/webp']);
function ticketDialog(files: Ticket[]) {
 const data = files.flatMap(file => file.preview && previewMimes.has(file.preview.mime) && /^[\w+/]+={0,2}$/.test(file.preview.base64)
  ? [{ id: file.id, name: file.name, ...file.preview }] : []);
 if (!data.length) return '';
 return '<dialog class="ticket-dialog" aria-labelledby="ticket-name"><header class="ticket-head"><h2 id="ticket-name"></h2>' +
  '<a class="mapbtn" id="ticket-download">下载票券</a><form method="dialog"><button class="mapbtn" autofocus>关闭</button></form>' +
  '</header><div class="ticket-content"></div></dialog><script id="ticket-data" type="application/json">' +
  JSON.stringify(data).replaceAll('<','\\u003c') + '</script><script>' + ticketScript + '</script>';
}

const ticketScript = `
const dialog = document.querySelector('.ticket-dialog');
const files = new Map(JSON.parse(document.getElementById('ticket-data').textContent).map(file => [file.id, file]));
const content = dialog.querySelector('.ticket-content');
const download = document.getElementById('ticket-download');
let opener, objectUrl;
document.addEventListener('click', event => {
 const button = event.target.closest('button[data-ticket]');
 const file = button && files.get(button.dataset.ticket);
 if (!file || dialog.open) return;
 const bytes = Uint8Array.from(atob(file.base64), value => value.charCodeAt(0));
 objectUrl = URL.createObjectURL(new Blob([bytes], {type:file.mime}));
 opener = button;
 document.getElementById('ticket-name').textContent = file.name;
 download.href = objectUrl;
 download.download = file.name;
 const preview = document.createElement(file.mime === 'application/pdf' ? 'iframe' : 'img');
 preview.title = file.name;
 if (preview.tagName === 'IMG') preview.alt = file.name;
 preview.src = objectUrl;
 content.replaceChildren(preview);
 dialog.showModal();
});
dialog.addEventListener('close', () => {
 content.replaceChildren();
 download.removeAttribute('href');
 URL.revokeObjectURL(objectUrl);
 opener?.focus({preventScroll:true});
});
`;

function stopHtml(stop: PlanStop, dayDate: string | null, tickets?: Tickets) {
 const when = [stop.start, stop.end].filter(Boolean).map(html).join(' – ');
 const info = stop.kind === 'transport'
  ? '<div class="dep">' + (stop.address ? '<span class="dep-n">' + html(stop.address) + '</span> ' : '<span class="dep-n">交通</span>') +
    (stop.arriveBy ? '<span class="be">最晚到达 ' + html(stop.arriveBy) + '</span>' : '') + '</div>'
  : paragraph(stop.address, 'en');
 const linkUrls = [...new Set([stop.mapUrl, ...stop.extraLinks].filter(Boolean))];
 const maps = linkUrls.map((url, index) => '<a class="mapbtn" rel="noreferrer" href="' + html(url) + '">' + (index ? '相关链接 ' + (index + 1) : '地图或路线') + '</a>').join('');
 const checked = verifiedTransit(stop, dayDate);
 const connections = checked?.legs ? transitConnections(checked.legs) : [];
 const details = checked?.legs ? '<ul class="transit-detail" aria-label="逐段时刻">' + checked.legs.map(leg => '<li>' +
  html(transitTime(leg.departure, checked.date) + ' – ' + transitTime(leg.arrival, checked.date) + ' · ' + leg.label +
   ' · ' + leg.from + ' → ' + leg.to) + '</li>').join('') + '</ul>' +
  connections.map(connection => '<div class="detail' + (connection.minutes < transferBuffer ? ' transit-risk' : '') + '">' +
   html(transitConnectionLabel(connection)) + '</div>').join('') : '';
 const transit = stop.kind === 'transport' ? (checked
  ? '<div class="detail">Entur · ' + html(checked.from + ' → ' + checked.to + ' · ' + checked.route + ' · 核对日期 ' + checked.checkedAt.slice(0, 10)) + '</div>'
  : '<div class="detail">班次及运营状态待核实</div>') : '';
 return '<li class="stop" data-kind="' + stop.kind + '" data-locked="' + stop.locked + '"><div class="time">' + when +
  '</div><div><div class="type">' + planKinds[stop.kind] + (stop.locked ? ' · 已锁定' : '') + '</div><h3>' + html(stop.title) +
  '</h3>' + info + transit + details + paragraph(stop.note) + (maps ? '<div class="maps">' + maps + '</div>' : '') + ticketLinks(tickets, tickets?.files.filter(file => file.stop === stop.id) ?? []) + '</div></li>';
}

export function travelPlanHtml(input: Plan, tickets?: Tickets) {
 const plan = travelPlan.parse(input);
 const dates = plan.days.flatMap(day => day.date ? [day.date] : []).sort();
 const range = dates.length ? ' · ' + dates[0] + (dates[0] !== dates.at(-1) ? ' 至 ' + dates.at(-1) : '') : '';
 const nav = plan.days.map((day, index) => '<a href="#day-' + (index + 1) + '">第 ' + (index + 1) + ' 天' + (day.date ? ' · ' + day.date.slice(5) : '') + '</a>').join('');
 const days = plan.days.map((day, index) => {
  const notes = planTimeNotes(day);
  return '<section class="day" id="day-' + (index + 1) + '" data-date="' + (day.date ?? '') + '"><header class="day-head"><div class="daynum">第 ' + (index + 1) + ' 天' +
   (day.date ? ' · ' + day.date : '') + '</div><h2>' + html(day.title || '第 ' + (index + 1) + ' 天') + '</h2>' +
   paragraph(day.stay, 'base') + '</header>' + paragraph(day.note, 'note') + '<ol class="timeline">' +
   day.stops.map(stop => stopHtml(stop, day.date, tickets)).join('') + '</ol>' + (notes.length ? '<ul class="checks">' + notes.map(note => '<li>' + html(note) + '</li>').join('') + '</ul>' : '') + '</section>';
 }).join('');
 const stopIds = new Set(plan.days.flatMap(day => day.stops.map(stop => stop.id)));
 const references = plan.publicSources?.map(source=>'<li><a rel="noreferrer" href="'+html(source.url)+'">'+html(source.title)+'</a></li>').join('');
 const tripTickets = ticketLinks(tickets, tickets?.files.filter(file => !file.stop || !stopIds.has(file.stop)) ?? []);
 return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>' +
  html(plan.title) + '</title><style>' + css + '</style></head><body><main><header class="hero"><h1>' + html(plan.title) +
  '</h1><p>' + plan.days.length + ' 天' + range + '</p></header><nav aria-label="逐日目录">' + nav +
  (plan.budget ? '<a href="#budget">预算</a>' : '') + (plan.reminders ? '<a href="#tips">行前提醒</a>' : '') + '</nav>' + days +
  (tripTickets ? '<section class="panel"><h2>整趟旅行的票券</h2>' + tripTickets + '</section>' : '') +
  section('budget','预算',plan.budget) + section('tips','行前提醒',plan.reminders) +
  (references ? '<section class="panel" id="sources"><h2>公开参考来源</h2><ul>'+references+'</ul></section>' : '') + '</main>' + ticketDialog(tickets?.files ?? []) + '</body></html>';
}

export function downloadTravelPlan(plan: Plan, tickets?: Tickets) {
 const url = URL.createObjectURL(new Blob([travelPlanHtml(plan, tickets)], { type: 'text/html;charset=utf-8' }));
 const link = document.createElement('a');
 link.href = url;
 link.download = (plan.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 80) || '旅行计划') + '.html';
 document.body.appendChild(link);
 link.click();
 link.remove();
 setTimeout(() => URL.revokeObjectURL(url), 15000);
}
