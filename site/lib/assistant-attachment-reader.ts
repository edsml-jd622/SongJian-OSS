import { attachmentImageBytes, attachmentOriginalBytes, attachmentTextLength, type AssistantAttachment } from './assistant-attachments';
import { uploadPreview } from './upload-preview';

export const assistantAttachmentAccept = '.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.pdf,.docx,.xlsx,.txt,.md,.csv,.tsv,.json,.log,image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,application/pdf';
const photo = /\b(?:jpe?g|png|webp|gif|heic|heif)$/i;
const plain = /^(?:txt|md|csv|tsv|json|log)$/i;

async function photoWithDetectedType(file: File) {
 const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
 const text = (start:number, end:number) => String.fromCharCode(...bytes.slice(start, end));
 let type = '';
 if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) type = 'image/jpeg';
 else if (bytes[0] === 0x89 && text(1, 4) === 'PNG') type = 'image/png';
 else if (text(0, 4) === 'GIF8') type = 'image/gif';
 else if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') type = 'image/webp';
 else if (text(4, 8) === 'ftyp') {
  const brands = [text(8, 12)];
  for (let offset = 16; offset + 4 <= bytes.length; offset += 4) brands.push(text(offset, offset + 4));
  if (brands.some(brand => ['avif','avis'].includes(brand))) type = 'image/avif';
  else if (brands.some(brand => ['heic','heix','hevc','hevx'].includes(brand))) type = 'image/heic';
  else if (brands.some(brand => ['mif1','msf1'].includes(brand))) type = 'image/heif';
 }
 return type && type !== file.type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

async function imageData(file: File) {
 const resized=await uploadPreview(await photoWithDetectedType(file),{maxSide:1400,maxBytes:attachmentImageBytes});
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(Error('图片预览无法读取。'));
  reader.readAsDataURL(resized);
 });
}

function xmlDocument(text:string) {
 if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('文件包含无法安全读取的 XML。');
 const xml=new DOMParser().parseFromString(text,'application/xml');
 if(xml.getElementsByTagName('parsererror').length)throw Error('文件内部格式无法读取。');
 return xml;
}
const tags = (element:Document|Element, name:string) => Array.from(element.getElementsByTagNameNS('*',name));

async function readOffice(file:File, type:'docx'|'xlsx') {
 const {BlobReader,TextWriter,ZipReader}=await import('@zip.js/zip.js');
 const reader=new ZipReader(new BlobReader(file),{useWebWorkers:false});
 try {
  const entries=await reader.getEntries();
  const read=async (path:string)=>{
   const entry=entries.find(item=>item.filename===path);
   if(!entry||entry.directory)return undefined;
   if(entry.uncompressedSize>5*1024*1024 || entry.encrypted)throw Error('文档内容过大或已加密。');
   return xmlDocument(await entry.getData(new TextWriter()));
  };
  if(type==='docx'){
   const doc=await read('word/document.xml');
   if(!doc)throw Error('没有找到 Word 正文。');
   return {text:tags(doc,'p').map(row=>tags(row,'t').map(cell=>cell.textContent).join('')).filter(Boolean).join('\n'),excerpt:false};
  }
  const sheets=entries.filter(row=>/^xl\/worksheets\/sheet\d+\.xml$/.test(row.filename))
   .sort((a,b)=>a.filename.localeCompare(b.filename,undefined,{numeric:true}));
  if(!sheets.length)throw Error('没有找到 Excel 工作表。');
  const strings=await read('xl/sharedStrings.xml');
  const values=strings ? tags(strings,'si').map(row=>tags(row,'t').map(cell=>cell.textContent).join('')) : [];
  const workbook=await read('xl/workbook.xml');
  const titles=workbook?tags(workbook,'sheet').map(node=>node.getAttribute('name')):[];
  const titlesByPath = new Map<string,string>();
  const relationships=await read('xl/_rels/workbook.xml.rels');
  if(workbook&&relationships){
   const paths=new Map(tags(relationships,'Relationship').map(row=>[row.getAttribute('Id'),row.getAttribute('Target')]));
   tags(workbook,'sheet').forEach(row=>{
    const relation=Array.from(row.attributes).find(attr=>attr.localName==='id'&&attr.namespaceURI)?.value;
    const target=relation&&paths.get(relation), name=row.getAttribute('name');
    if(target&&name)titlesByPath.set(target.startsWith('/')?target.slice(1):'xl/'+target,name);
   });
  }
  const snippets:string[]=[];
  let count=0, excerpt=sheets.length>10;
  for (const [index,sheet] of sheets.slice(0,10).entries()) {
   const xml=await read(sheet.filename);
   if(!xml)continue;
   const rows=tags(xml,'row');
   if(rows.length>300)excerpt=true;
   const body=rows.slice(0,300).map(row=>tags(row,'c').map(cell=>{
    const type=cell.getAttribute('t'), value=tags(cell,'v')[0]?.textContent??'';
    const data=type==='s'?values[Number(value)]??'':type==='inlineStr'?tags(cell,'t').map(t=>t.textContent).join(''):value;
    return data? (cell.getAttribute('r')??'')+'='+data : '';
   }).filter(Boolean).join('\t')).filter(Boolean).join('\n');
   const section=(titlesByPath.get(sheet.filename)||titles[index]||'工作表 '+(index+1))+'\n'+body;
   snippets.push(section);count+=section.length;
   if(count>=attachmentTextLength){excerpt=true;break;}
  }
  return {text:snippets.join('\n\n'),excerpt};
 } finally { await reader.close(); }
}

export async function prepareAssistantAttachment(file:File):Promise<AssistantAttachment> {
 if(file.size<=0||file.size>attachmentOriginalBytes)throw Error('请选择非空且不超过 12 MB 的文件。');
 const name=file.name.slice(0,180);
 const id=crypto.randomUUID(), extension=file.name.split('.').at(-1)?.toLowerCase()??'';
 if(photo.test(extension)||/^image\/(?:jpeg|png|webp|gif|heic|heif)$/.test(file.type)){
  try { return {id,name,kind:'image',images:[await imageData(file)]}; }
  catch { throw Error('无法读取这张照片。请重新选择，或将原图转换为 JPEG 后再试。'); }
 }
 let text='', images:string[]|undefined, excerpt=false;
 if(extension==='pdf'||file.type==='application/pdf'){
  const {readAssistantPdf}=await import('./assistant-pdf-reader');
  const parsed=await readAssistantPdf(file);
  text=parsed.text; excerpt=parsed.excerpt;
  if(parsed.scans.length)images=await Promise.all(parsed.scans.map((blob,index)=>imageData(new File([blob],'page-'+index+'.png',{type:'image/png'}))));
 } else if(extension==='docx'||extension==='xlsx') {
  ({text,excerpt}=await readOffice(file,extension));
 } else if(plain.test(extension)){
  text=await file.slice(0,attachmentTextLength*4+16).text();
  excerpt=file.size>attachmentTextLength*4+16;
  if (text.includes('\u0000')) throw Error('请将文本文件另存为 UTF-8 再上传。');
 } else throw Error('请选择图片、PDF、DOCX、XLSX、TXT、Markdown、CSV 或 JSON 文件。');
 text=text.trim();
 excerpt ||= text.length>attachmentTextLength;
 if(!text&&!images?.length)throw Error('没有提取到可参考的文字或页面。');
 return {id,name,kind:'document',...(text?{text:text.slice(0,attachmentTextLength)}:{}),...(images?.length?{images}:{}),...(excerpt?{excerpt:true}:{})};
}
