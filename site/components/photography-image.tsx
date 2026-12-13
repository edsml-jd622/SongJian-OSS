'use client';
import { useState, type ImgHTMLAttributes } from 'react';
import BlurImage from './blur-image';
import { photoSource, photoSources } from '@/lib/photography-media';
export default function PhotographyImage({ src = '', sizes = '100vw', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
 const [failed, setFailed] = useState<string | null>(null);
 const responsive = typeof src === 'string' && failed !== src;
 return <BlurImage {...props} src={responsive ? photoSource(src, 800) : src} srcSet={responsive ? photoSources(src) : undefined} sizes={responsive ? sizes : undefined} onError={event => { setFailed(typeof src==='string'?src:null); props.onError?.(event); }} />;
}
