'use client';

import { maxSharedCoverBytes } from '@/lib/shared-food';
import { uploadPreview } from '@/lib/upload-preview';
import { CoverPicker } from './food-ui';
import type { ComponentProps } from 'react';

export async function prepareSharedCover(file: File) {
 if (file.size > 20 * 1024 * 1024) throw new Error('每张照片请小于 20 MB。');
 const jpeg = await uploadPreview(file, { maxSide: 420, maxBytes: maxSharedCoverBytes });
 return new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('照片无法读取，请重试。'));
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.readAsDataURL(jpeg);
 });
}

export default function SharedCoverPicker(props: Omit<ComponentProps<typeof CoverPicker>, 'uploadImage' | 'imageUrl'>) {
 return <CoverPicker {...props} uploadImage={prepareSharedCover} imageUrl={value => value.startsWith('/api/') ? value : 'data:image/jpeg;base64,' + value}/>;
}
