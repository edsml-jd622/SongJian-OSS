import csv,zipfile,io,collections,sys
def rows(f,table=''):
 z=zipfile.ZipFile(f+'.zip')
 for file in z.namelist():
  if (not table or file.endswith('/'+table+'.csv')) and file.endswith('.csv'):
   yield from csv.DictReader(io.TextIOWrapper(z.open(file),encoding='utf-8-sig'))

# Run from the directory holding tw.zip and us.zip with the candidate source path as argument.
from pathlib import Path
import json,re,math
from opencc import OpenCC
from pypinyin import lazy_pinyin
cc=OpenCC('t2s')
root=Path(sys.argv[1])
tw=['熱量','粗蛋白','總碳水化合物','粗脂肪','膳食纖維','糖質總量','鈉','飽和脂肪']
us=['1008','1003','1005','1004','1079','2000','1093','1258']
data=[]; core={}; seen=set()
common={
'173424':('水煮蛋','水煮鸡蛋 白煮蛋 熟鸡蛋', '个',50),
'171287':('鸡蛋（生）','生鸡蛋 鸡蛋','个',50),
'173944':('香蕉','中等香蕉','根',118),
'171688':('苹果（带皮）','苹果','个',182),
'172688':('全麦面包','全麦吐司','片',32),
'174924':('白面包','白吐司','片',29),
'168878':('米饭（熟）','米饭 熟米饭 长粒米饭','碗',150),
'168877':('大米（生）','生米 生大米 大米'),
'171477':('烤鸡胸肉','烤鸡胸 熟烤鸡胸肉'),
'171077':('鸡胸肉（生，去皮）','生鸡胸肉 去皮生鸡胸'),
'169705':('燕麦（干）','燕麦 干燕麦'),
'170026':('土豆（生，带皮）','土豆 马铃薯'),
'170379':('西兰花（生）','西兰花 绿花椰菜'),
'170457':('西红柿（生）','西红柿 番茄'),
'171265':('全脂牛奶','全脂鲜奶'),
'171705':('牛油果','鳄梨 酪梨'),
'171711':('蓝莓','蓝莓鲜果'),
'175167':('三文鱼（生，养殖）','生三文鱼 鲑鱼刺身')}
def add(src,id,name,aliases,vals,unit=None):
 nums=[round(max(0,float(n)),3) if n and n.strip() else None for n in vals]
 if None in nums[:4] or len(name)>100 or not name or name.lower() in seen:return
 seen.add(name.lower())
 py=lazy_pinyin(name) if re.search('[一-龥]',name) else []
 words=' '.join([aliases,''.join(py),''.join(a[0] for a in py if a)])
 data.append([src+id,name,words.strip(),nums,unit])
 if src=='u' and id in common:
  for k in [name,*common[id][1].split()]:
   core[k]=[src+id,name,'',nums,unit]
nut=collections.defaultdict(dict)
for r in rows('us','food_nutrient'):
 if r['nutrient_id'] in us:nut[r['fdc_id']][r['nutrient_id']]=r['amount']
foods=list(rows('us','food'))
for r in sorted(foods,key=lambda x:x['fdc_id'] not in common):
 id=r['fdc_id'];n=r['description'].split(' (Includes foods')[0]
 if id in common:
  cn,alias,*unit=common[id];add('u',id,cn,n+' '+alias,[nut[id].get(k) for k in us],unit or None)
 elif r['food_category_id'] in '1 2 4 5 8 9 11 12 15 16 18 20 23'.split() and len(n)<80:
  add('u',id,n,'',[nut[id].get(k) for k in us])
print('US',len(data))
meta={};nut.clear()
for r in rows('tw'):
 id=r['整合編號'];meta[id]=r
 if r['分析項'] in tw:nut[id][r['分析項']]=r['每100克含量']
for id,r in sorted(meta.items()):
 n=cc.convert(r['樣品名稱']).strip()
 desc=r['內容物描述']
 if '樣品狀態:生;' in desc and not re.search('生|熟|煮|炸|炒|烤|蒸|干|粉|酱|油',n) and r['食品分類'] in ('肉類','蔬菜類','魚貝類'):n+='（生）'
 a=cc.convert(r['俗名'])[:90]+' '+r['樣品英文名稱'][:90]+' '+r['樣品名稱']
 for x,y in [('马铃薯','土豆'),('酪梨','牛油果'),('凤梨','菠萝'),('鲑鱼','三文鱼'),('优格','酸奶'),('鲜乳','牛奶'),('奇异果','猕猴桃'),('甘薯','红薯'),('花椰菜','菜花'),('番茄','西红柿'),('地瓜','红薯'),('高丽菜','卷心菜'),('吐司','面包')]:
  if x in n:a+=' '+y
 before=len(data)
 add('t',id,n,a,[nut[id].get(k) for k in tw])
 if len(data)>before and len(n)<=10 and '(' not in n and not re.search('平均值|[0-9]',n):
  core.setdefault(n,[*data[-1][:2],'',*data[-1][3:]])
for k in ['面包','鸡胸肉','鸡肉','米','鱼','牛肉','豆腐','牛奶','肉','三文鱼','奶','饭','蛋']:core.pop(k,None)
def save(p,d): (root/p).write_text(json.dumps(d,ensure_ascii=False,separators=(',',':')),encoding='utf8')
save('public/food-catalog-v1.json',data)
save('lib/food-core.json',core)
print('total',len(data),'core',len(core),[k for k in ['水煮蛋','香蕉','米饭','蓝莓'] if k not in core])
