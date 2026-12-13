import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { attachmentTextLength } from './assistant-attachments';

GlobalWorkerOptions.workerSrc = pdfWorker;
const pageLimit = 12;

async function preview(page: Awaited<ReturnType<Awaited<ReturnType<typeof getDocument>['promise']>['getPage']>>) {
 const original = page.getViewport({scale:1});
 const viewport = page.getViewport({scale:Math.min(2,1350/Math.max(original.width,original.height))});
 const canvas = document.createElement('canvas');
 canvas.width = Math.ceil(viewport.width);
 canvas.height = Math.ceil(viewport.height);
 await page.render({canvas,viewport}).promise;
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error('PDF 页面无法预览。')),'image/png'));
}

export async function readAssistantPdf(file: File) {
 const task = getDocument({data:await file.arrayBuffer(),isEvalSupported:false,disableFontFace:true,useSystemFonts:true});
 try {
  const pdf=await task.promise;
  const snippets: string[] = [], scans: Blob[] = [];
  let chars = 0, excerpt = pdf.numPages > pageLimit;
  for (let index=1;index<=Math.min(pageLimit,pdf.numPages);index++) {
   const page=await pdf.getPage(index);
   try {
    const content=await page.getTextContent();
    const text=content.items.map(item=>'str' in item ? item.str+(item.hasEOL?'\n':' ') : '').join('').trim();
    if (text) {
     const section='第 '+index+' 页\n'+text;
     snippets.push(section);
     chars+=section.length;
     if(chars>=attachmentTextLength){excerpt=true;break;}
    } else if (scans.length<2) scans.push(await preview(page));
    else excerpt=true;
   } finally { page.cleanup(); }
  }
  return { text:snippets.join('\n\n'), scans, excerpt };
 } finally { await task.destroy(); }
}
