export async function readFileBody(request: Request, max: number, fail: (message: string, status: number) => Response): Promise<ArrayBuffer | Response> {
 if (!request.body) return fail('没有收到文件。', 400);
 if (Number(request.headers.get('Content-Length')) > max) return fail('文件超过大小限制。', 413);
 const reader = request.body.getReader();
 const chunks: Uint8Array<ArrayBuffer>[] = [];
 let size = 0;
 try {
  for (;;) {
   const { done, value } = await reader.read();
   if (done) break;
   size += value.byteLength;
   if (size > max) return fail('文件超过大小限制。', 413);
   chunks.push(new Uint8Array(value));
  }
 } finally { void reader.cancel().catch(() => {}); }
 return new Blob(chunks).arrayBuffer();
}

export function matchesAttachment(bytes: Uint8Array, mime: string) {
 const head = new TextDecoder().decode(bytes.subarray(0, 12));
 switch (mime) {
  case 'application/pdf': return head.startsWith('%PDF-');
  case 'image/jpeg': return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  case 'image/png': return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  case 'image/webp': return head.startsWith('RIFF') && head.slice(8) === 'WEBP';
  default: return false;
 }
}
