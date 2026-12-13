'use strict';
const $=s=>document.querySelector(s);
let en=false,tab=0,rows;
const t=(a,b)=>en?b:a;
const button=(label,fn)=>{const el=document.createElement('button');el.textContent=label;el.onclick=fn;return el};
function reset(){
 rows=[[['蓝莓酸奶','Blueberry yogurt',138],['燕麦片','Rolled oats',164]],[['河畔慢跑','Riverside jog',30],['拉伸','Stretching',10]],[['今天骑车穿过了松林。','Rode through the pine woods today.',1]]];
 tab=0;render()
}
function render(){
 document.documentElement.lang=en?'en':'zh-CN';
 $('#lang').textContent=t('EN','中文');$('#reset').textContent=t('重置体验','Reset demo');
 $('#date').textContent=new Date().toLocaleDateString(en?'en-GB':'zh-CN',{weekday:'long',day:'numeric',month:'long'});
 $('#title').textContent=t('今天的生活','Today at a glance');
 $('#hint').textContent=t('交互演示 · 使用虚构记录，改动仅保留到页面刷新。','Interactive demo · Sample records reset on reload.');
 const names=en?['Meals','Exercise','Journal']:['饮食','健身','日记'],units=en?['kcal','min','entries']:['千卡','分钟','篇'];
 $('nav').replaceChildren();$('#totals').replaceChildren();
 names.forEach((name,i)=>{
  const choose=()=>{tab=i;render()};
  const card=button(name,choose),link=button(name,choose);
  for(const b of [card,link])b.setAttribute('aria-pressed',String(tab===i));
  const count=document.createElement('strong'),unit=document.createElement('span');
  count.textContent=rows[i].reduce((sum,r)=>sum+r[2],0);unit.textContent=units[i];
  card.append(count,unit);$('#totals').append(card);$('nav').append(link);
 });
 const list=$('#list');list.replaceChildren();
 rows[tab].forEach((row,i)=>{
  const line=document.createElement('div'),name=document.createElement('b'),value=document.createElement('small');
  name.textContent=row[+en];value.textContent=tab===2?'':row[2]+' '+units[tab];
  line.className='line';line.append(name,value,button(t('编辑','Edit'),()=>edit(i)),button(t('删除','Delete'),()=>{rows[tab].splice(i,1);render()}));list.append(line);
 });
 if(!rows[tab].length)list.textContent=t('还没有记录。','No records yet.');
 $('#add').textContent=t('＋ 新增记录','+ Add record');$('#add').onclick=()=>edit(-1);
 $('#notice').textContent=t('请勿输入真实私人信息。此演示不上传数据，不调用 AI。','Use fictional details. This demo sends no records and makes no AI calls.');
 $('#amount span').textContent=units[tab];
}
function edit(i){
 const row=rows[tab][i],dialog=$('dialog');
 $('h2').textContent=row?t('编辑记录','Edit record'):t('新增记录','Add record');
 $('#label').textContent=tab===2?t('日记','Journal entry'):t('名称','Name');
 $('#name').value=row?.[+en]||'';$('#amount').hidden=tab===2;$('#qty').disabled=tab===2;$('#qty').value=row?.[2]||'';
 $('#save').textContent=t('保存','Save');$('#cancel').textContent=t('取消','Cancel');$('#cancel').onclick=()=>dialog.close();
 $('form').onsubmit=e=>{
  e.preventDefault();const text=$('#name').value.trim();if(!text)return;
  const next=row&&row[+en]===text?[...row]:[text,text];next[2]=tab===2?1:Number($('#qty').value);
  rows[tab][i<0?rows[tab].length:i]=next;dialog.close();render()
 };
 dialog.showModal();
}
$('#lang').onclick=()=>{en=!en;render()};$('#reset').onclick=reset;reset();
