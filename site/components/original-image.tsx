'use client';
import { useEffect, useState } from 'react';
import BlurImage from './blur-image';
import PhotographyImage from './photography-image';
// The visible display remains until a complete, decoded original is ready.
// Unmounting/timeout cancels the candidate and cannot replace a newer photo.
export default function OriginalImage({ src, alt, className, preferOriginal = true, responsive = false }: { src: string; alt: string; className?: string; preferOriginal?: boolean; responsive?: boolean }) {
 const [loaded, setLoaded] = useState<{ base: string; url: string } | null>(null);
 useEffect(() => {
  if (!preferOriginal || !src.startsWith('/api/images/')) return;
  let active = true; const candidate = new Image();
  const url = src + (src.includes('?') ? '&' : '?') + 'quality=original';
  const timer = setTimeout(() => { active = false; candidate.src = ''; }, 12000);
  candidate.onload = () => { void candidate.decode().then(() => { if (active) { setLoaded({ base: src, url }); clearTimeout(timer); } }).catch(() => {}); };
  candidate.onerror = () => { clearTimeout(timer); };
  candidate.src = url;
  return () => { active = false; clearTimeout(timer); candidate.onload = null; candidate.onerror = null; candidate.src = ''; };
 }, [src, preferOriginal]);
 if(responsive&&!(preferOriginal&&loaded?.base===src))return <PhotographyImage className={className} src={src} sizes="100vw" alt={alt}/>;
 return <BlurImage className={className} src={preferOriginal && loaded?.base === src ? loaded.url : src} alt={alt} onError={() => setLoaded(null)} />;
}
