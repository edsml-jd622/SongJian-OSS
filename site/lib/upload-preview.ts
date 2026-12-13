async function previewSource(file: File) {
 try {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return { image, width: image.width, height: image.height, dispose: () => image.close() };
 } catch {
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
   await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(Error('无法解码图片。'));
    image.src = url;
   });
   return { image, width: image.naturalWidth, height: image.naturalHeight, dispose: () => URL.revokeObjectURL(url) };
  } catch (error) {
   URL.revokeObjectURL(url);
   throw error;
  }
 }
}

export async function uploadPreview(file: File, { maxSide = 1600, maxBytes = 2 * 1024 * 1024 } = {}) {
 const source = await previewSource(file);
 try {
  if (!source.width || !source.height) throw Error('无法解码图片。');
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw Error('无法生成照片预览，请重试。');
  for (const size of [1, 0.8, 0.64]) {
   canvas.width = Math.max(1, Math.round(source.width * scale * size));
   canvas.height = Math.max(1, Math.round(source.height * scale * size));
   context.fillStyle = '#fff';
   context.fillRect(0, 0, canvas.width, canvas.height);
   context.drawImage(source.image, 0, 0, canvas.width, canvas.height);
   for (const quality of [0.9, 0.8, 0.65]) {
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(Error('照片预览生成失败。')), 'image/jpeg', quality));
    if (blob.size <= maxBytes) return blob;
   }
  }
  throw Error('照片预览过大，请换一张照片。');
 } finally { source.dispose(); }
}
