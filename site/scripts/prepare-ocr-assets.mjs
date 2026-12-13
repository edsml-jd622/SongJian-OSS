import { mkdir, copyFile, readdir } from 'node:fs/promises';
// Generated from lockfile-pinned npm packages. No CDN code or image upload.
export async function prepareOcrAssets() {
 const root=new URL('../public/ocr/v7/',import.meta.url);
 await mkdir(root,{recursive:true});
 await copyFile(new URL('../node_modules/tesseract.js/dist/worker.min.js',import.meta.url),new URL('worker.min.js',root));
 const core=new URL('../node_modules/tesseract.js-core/',import.meta.url);
 for(const name of await readdir(core))if(name.endsWith('.wasm.js'))await copyFile(new URL(name,core),new URL(name,root));
 for(const lang of ['eng','chi_sim'])await copyFile(new URL(`../node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,import.meta.url),new URL(`${lang}.traineddata.gz`,root));
 await copyFile(new URL('../node_modules/tesseract.js/LICENSE.md',import.meta.url),new URL('TESSERACT-LICENSE',root));
 await copyFile(new URL('LICENSE',core),new URL('CORE-LICENSE',root));
}
