export function parseCsv(csv:string) {
 const text=csv.replace(/^\uFEFF/,'');
 const rows:string[][]=[];
 let row:string[]=[],field='',quoted=false,closed=false;
 function finishField(){row.push(field);field='';closed=false;}
 function finishRow(){finishField();rows.push(row);row=[];}
 for(let i=0;i<text.length;i++){
  const char=text[i];
  if(quoted){
   if(char!=='"')field+=char;
   else if(text[i+1]==='"'){field+='"';i++;}
   else{quoted=false;closed=true;}
  }else if(char===',')finishField();
  else if(char==='\n'||char==='\r'){if(char==='\r'&&text[i+1]==='\n')i++;finishRow();}
  else if(closed)throw Error('CSV 引号结束后应为逗号或换行。');
  else if(char==='"'){
   if(field)throw Error('CSV 有未转义的引号。');
   quoted=true;
  }else field+=char;
 }
 if(quoted)throw Error('CSV 有未闭合的引号。');
 if(row.length||field||closed)finishRow();
 return rows;
}
