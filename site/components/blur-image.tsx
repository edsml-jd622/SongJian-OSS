// Lucian UX/UI Prompt #258 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#258
'use client';
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';

// Keep native image sizing, lazy loading, priority and authenticated URLs.
// A request is ready only after load/decode, never after a simulated timer.
export default function BlurImage({ src, className = '', onLoad, onError, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
 const ref = useRef<HTMLImageElement>(null);
 const generation = useRef(0);
 const [result, setResult] = useState<{ src: typeof src; state: 'ready' | 'error' } | null>(null);
 useEffect(() => {
  const node = ref.current, current = ++generation.current;
  if (node?.complete && node.naturalWidth) {
   void node.decode().catch(() => {}).then(() => { if (generation.current === current) setResult({ src, state: 'ready' }); });
  }
  return () => { generation.current++; };
 }, [src]);
 const state = result && result.src === src ? result.state : 'loading';
 return <img {...props} ref={ref} src={src} className={'u258-image ' + className} data-image-state={state} aria-busy={state === 'loading'} onLoad={event => {
  const node = event.currentTarget, current = generation.current;
  void node.decode().catch(() => {}).then(() => { if (generation.current === current) setResult({ src, state: 'ready' }); });
  onLoad?.(event);
 }} onError={event => { setResult({ src, state: 'error' }); onError?.(event); }} />;
}
