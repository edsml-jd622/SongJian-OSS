'use client';

import { useEffect, useRef, type RefObject } from 'react';

const reduceMotion = () => motionPreference().matches;

export function syncAssistantViewport(dialog: HTMLDialogElement) {
 const viewport = window.visualViewport;
 if (!viewport) return;
 dialog.style.setProperty('--assistant-height', viewport.height + 'px');
 dialog.style.setProperty('--assistant-top', viewport.offsetTop + 'px');
}

function buttonFrame(dialog: HTMLDialogElement, trigger: HTMLElement | null): Keyframe | null {
 if (!trigger?.isConnected) return null;
 const button = trigger.getBoundingClientRect();
 const panel = dialog.getBoundingClientRect();
 if (!button.width || !button.height || !panel.width || !panel.height) return null;
 const dx = (button.left + button.width / 2) - (panel.left + panel.width / 2);
 const dy = (button.top + button.height / 2) - (panel.top + panel.height / 2);
 return {
  transform: `translate(${dx}px, ${dy}px) scale(${button.width / panel.width}, ${button.height / panel.height})`,
  borderRadius: '50%',
  backgroundColor: getComputedStyle(trigger).backgroundColor,
 };
}

function currentFrame(dialog: HTMLDialogElement): Keyframe {
 const style = getComputedStyle(dialog);
 return { transform: style.transform, borderRadius: style.borderRadius, backgroundColor: style.backgroundColor, opacity: style.opacity };
}

export function useAssistantDialogMotion(dialog: RefObject<HTMLDialogElement | null>, surface: RefObject<HTMLDivElement | null>) {
 const running = useRef<Animation[]>([]);

 function cancelMotion() {
  for (const animation of running.current) animation.cancel();
  running.current = [];
 }

 useEffect(() => cancelMotion, []);

 function play(node: HTMLDialogElement, content: HTMLDivElement, frames: Keyframe[], contentFrames: Keyframe[], closing: boolean) {
  const duration = closing ? 235 : 350;
  const shared = { duration, fill: 'both' as const };
  const motion = node.animate(frames, { ...shared, easing: closing ? 'cubic-bezier(.42,0,.62,1)' : 'cubic-bezier(.28,.12,.23,1)' });
  const fade = content.animate(contentFrames, shared);
  motion.currentTime = 0;
  fade.currentTime = 0;
  running.current = [motion, fade];
  void Promise.all([motion.finished, fade.finished]).then(() => {
   if (running.current[0] !== motion) return;
   if (closing && node.open) node.close();
   cancelMotion();
  }).catch(() => {});
 }

 function open(trigger: HTMLElement | null) {
  const node = dialog.current;
  if (!node || node.open) return false;
  if (node.dataset.closing === 'true') reset();
  syncAssistantViewport(node);
  node.showModal();
  const content = surface.current;
  if (content && typeof node.animate === 'function' && !reduceMotion()) {
   const start = buttonFrame(node, trigger);
   if (start) play(node, content, [
    { ...start, opacity: 0 }, { opacity: 1, offset: .32 }, { ...currentFrame(node), opacity: 1 },
   ], [
    { opacity: 0 }, { opacity: 0, offset: .38 }, { opacity: 1, offset: .9 }, { opacity: 1 },
   ], false);
  }
  // Expose the panel only after setting its first animation frame.
  node.dataset.motionReady = 'true';
  // Commit the backdrop's transparent starting style in the native top layer.
  void getComputedStyle(node, '::backdrop').opacity;
  node.dataset.shown = 'true';
  return true;
 }

 function close(trigger: HTMLElement | null) {
  const node = dialog.current;
  if (!node?.open || node.dataset.closing === 'true') return;
  const content = surface.current;
  const start = currentFrame(node);
  const opacity = content ? getComputedStyle(content).opacity : '1';
  cancelMotion();
  const end = content && typeof node.animate === 'function' && !reduceMotion() ? buttonFrame(node, trigger) : null;
  node.dataset.closing = 'true';
  if (!content || !end) {
   node.close();
   return;
  }
  delete node.dataset.shown;
  play(node, content, [start, { opacity: start.opacity, offset: .7 }, { ...end, opacity: 0 }],
   [{ opacity }, { opacity: 0, offset: .5 }, { opacity: 0 }], true);
 }

 function reset() {
  cancelMotion();
  const node = dialog.current;
  if (!node) return;
  delete node.dataset.shown;
  delete node.dataset.closing;
  delete node.dataset.motionReady;
 }

 return { open, close, reset };
}


import {motionPreference} from "./site-motion";
