export function coverCanvas(width:number,height:number){
 const node=document.createElement('canvas');
 node.width=width;
 node.height=height;
 const context=node.getContext('2d');
 if(!context)throw Error('此浏览器暂时无法处理照片。');
 return {node,context};
}

type CoverCanvas=ReturnType<typeof coverCanvas>;

function subjectBounds({node,context}:CoverCanvas){
 const {width,height}=node;
 const {data}=context.getImageData(0,0,width,height);
 let left=width,top=height,right=-1,bottom=-1;
 for(let y=0;y<height;y++){
  for(let x=0;x<width;x++){
   if(data[(y*width+x)*4+3]<48)continue;
   left=Math.min(left,x);right=Math.max(right,x);
   top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
 }
 if(right<left)throw Error('没有找到可预览的主体。');
 return {left,top,width:right-left+1,height:bottom-top+1};
}

export function whiteCoverFrame(layer:CoverCanvas,fitSubject:boolean){
 if(!fitSubject){
  const {node,context}=layer;
  context.globalCompositeOperation='destination-over';
  context.fillStyle='#fff';
  context.fillRect(0,0,node.width,node.height);
  return node;
 }
 const {left,top,width,height}=subjectBounds(layer);
 const padding=Math.max(3,Math.ceil(Math.max(width,height)*.045));
 const frame=coverCanvas(width+2*padding,height+2*padding);
 frame.context.fillStyle='#fff';
 frame.context.fillRect(0,0,frame.node.width,frame.node.height);
 frame.context.drawImage(layer.node,padding-left,padding-top);
 return frame.node;
}
