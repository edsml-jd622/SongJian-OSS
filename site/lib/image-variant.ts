import { PhotonImage, SamplingFilter, resize } from '@cf-wasm/photon/workerd';
import { imageSize } from 'image-size';
import { photoWidths } from './photography-media';
export function imageWidth(value: string | null) {
 const width = Number(value);
 return value && photoWidths.some(item => item === width) ? width : null;
}
// Decode only bounded cloud display images. No original service calls or writes.
export function resizeDisplay(bytes: Uint8Array, width: number) {
 if (bytes.length > 1024 * 1024) throw Error('Display too large');
 const size = imageSize(bytes);
 if (!size.width || !size.height || size.width * size.height > 4_000_000) throw Error('Display dimensions too large');
 if (size.width <= width) return null;
 const input = PhotonImage.new_from_byteslice(bytes);
 let output: PhotonImage | undefined;
 try {
  output = resize(input, width, Math.max(1, Math.round(size.height * width / size.width)), SamplingFilter.Triangle);
  return new Uint8Array(output.get_bytes_webp());
 } finally { output?.free(); input.free(); }
}
