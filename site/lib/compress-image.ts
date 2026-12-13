import { PhotonImage, SamplingFilter, resize } from '@cf-wasm/photon/workerd';
import { imageSize } from 'image-size';
// A bounded thumbnail keeps decoding within the Worker memory budget. The
// original stays intact in R2; the browser supplies a preview for large images.
export function compressDisplay(bytes: Uint8Array, preview?: Uint8Array) {
 const source = preview ?? bytes;
 const dimensions = imageSize(source);
 if (!dimensions.width || !dimensions.height || dimensions.width * dimensions.height > 4_000_000) throw new Error('请重新选择照片以生成压缩预览。');
 const input = PhotonImage.new_from_byteslice(source);
 let output: PhotonImage | undefined;
 try {
  for (const edge of [1600, 1280, 1024, 800, 640]) {
   const scale = Math.min(1, edge / Math.max(input.get_width(), input.get_height()));
   output = resize(input, Math.max(1, Math.round(input.get_width() * scale)), Math.max(1, Math.round(input.get_height() * scale)), SamplingFilter.Triangle);
   const result = output.get_bytes_webp();
   output.free(); output = undefined;
   if (result.length <= 1024 * 1024) return new Uint8Array(result);
  }
  throw new Error('图片压缩后仍过大，请换一张照片。');
 } finally { output?.free(); input.free(); }
}
