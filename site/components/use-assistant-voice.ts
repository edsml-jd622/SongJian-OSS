'use client';

import { useEffect, useRef, useState } from 'react';

import { relayTranscript } from './assistant-relay-voice';

import {captureFrames,privateProvider,startLive,startOfficial} from './assistant-live-voice';

const secondsLimit = 120;
const byteLimit = 4 * 1024 * 1024;
const sampleRate = 16000;
const recorderTypes = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
class VoiceInputError extends Error {}

export type VoiceClip = { audio: Blob; seconds: number };
type Phase = 'idle' | 'permission' | 'recording' | 'loading' | 'transcribing' | 'ready' | 'failed';
type Recording = { recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; bytes: number; started: number; pausedAt?:number; pausedMs:number; capture?:ReturnType<typeof captureFrames>; live?:ReturnType<typeof startLive>|ReturnType<typeof startOfficial>; clock?: ReturnType<typeof setInterval> };

async function decode(audio: Blob) {
 const context = new OfflineAudioContext(1, 1, sampleRate);
 const buffer = await context.decodeAudioData(await audio.arrayBuffer());
 const length = Math.min(buffer.length, secondsLimit * sampleRate);
 const samples = new Float32Array(length);
 for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
  const data = buffer.getChannelData(channel);
  for (let i = 0; i < length; i++) samples[i] += data[i] / buffer.numberOfChannels;
 }
 if (samples.length < sampleRate / 3) throw new VoiceInputError('录音太短，请再说一次。');
 let peakWindow = 0;
 for (let start = 0; start < samples.length; start += 1600) {
  let squared = 0;
  for (let i = start; i < Math.min(start + 1600, samples.length); i++) squared += samples[i] ** 2;
  peakWindow = Math.max(peakWindow, squared);
 }
 if (Math.sqrt(peakWindow / 1600) < 0.004) throw new VoiceInputError('没有检测到清楚的声音，请靠近麦克风再试。');
 return samples;
}

function releaseRecording(recording: Recording) {
 clearInterval(recording.clock);
 recording.stream.getTracks().forEach(track => track.stop());
 if (recording.recorder.state !== 'inactive') recording.recorder.stop();
}

function permissionMessage(error: unknown) {
 if (error instanceof DOMException) {
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return '麦克风权限未开启，请检查浏览器设置。';
  if (error.name === 'NotFoundError') return '没有找到可用的麦克风。';
 }
 return '无法启动麦克风，请检查设备后重试。';
}

export function useAssistantVoice(scope:string, official:boolean, onText: (text: string) => void, auto=false) {
 const [phase, setPhase] = useState<Phase>('idle');
 const [clip, setClip] = useState<VoiceClip | null>(null);
 const [partial,setPartial]=useState('');
 const [engine,setEngine]=useState('');
 const [paused,setPaused]=useState(false);
 const wave=useRef<HTMLDivElement|null>(null);
 const [seconds, setSeconds] = useState(0);
 const [error, setError] = useState('');
 const session = useRef(0);
 const recording = useRef<Recording | null>(null);
 const relay = useRef<AbortController | null>(null);
 const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
 const onTextRef = useRef(onText);
 onTextRef.current = onText;

 function release() {
  session.current++;
  relay.current?.abort();
  relay.current=null;
  clearTimeout(timeout.current);
  const current = recording.current;
  recording.current = null;
  if (current) {current.capture?.close();releaseRecording(current);}
 }

 useEffect(() => release, []);

 function reset() {
  release();
  setPhase('idle');setPaused(false);setPartial('');
  setClip(null);
  setSeconds(0);
  setError('');
 }

 async function transcribe(voice: VoiceClip, id = session.current, tryOfficial=official) {
  setError('');
  setPhase('loading');
  try {
   const samples = await decode(voice.audio);
   if (id !== session.current) return;
   {
    const controller=new AbortController();
    relay.current=controller;
    setPhase('transcribing');
    timeout.current=setTimeout(()=>controller.abort(),90000);
    try {
     if(tryOfficial){
      try{
       const live=startOfficial(scope,controller.signal,text=>{if(id===session.current)setPartial(text)});
       for(let i=0;i<samples.length;i+=160000){
        live.push(samples.subarray(i,i+160000));
        await live.drain();
       }
       const text=await live.finish(samples.length/sampleRate);
       if(id===session.current){onTextRef.current(text);setPhase('ready')}
       return;
      }catch{controller.signal.throwIfAborted()}
     }
     setEngine(official?'已回退至私人服务器':'私人服务器');setPartial('');
     const provider=privateProvider(scope);
     const parts:string[]=[];
     for(let pos=0;pos<samples.length;){
      let next=Math.min(pos+160000,samples.length);
      if(samples.length-next<6400)next=samples.length;
      const chunk=samples.slice(pos,next);pos=next;
      if(!chunk.some(x=>Math.abs(x)>.004))continue;
      const result=await provider.transcribe(chunk,controller.signal).catch(()=>{
       controller.signal.throwIfAborted();return relayTranscript(chunk,scope,controller.signal);
      });
      if(result)parts.push(result);
      if(id===session.current)setPartial(parts.join(''));
     }
     const text=parts.join('');
     if(!text)throw Error('没有识别到文字。');
     if(id===session.current){onTextRef.current(text);setPhase('ready');}
    } catch(cause){
     if(id===session.current){
      setPhase('failed');
      setError(controller.signal.aborted?'转写超时，录音已保留。':cause instanceof Error?cause.message:'语音中转暂不可用。');
     }
    } finally {
     if(id===session.current){clearTimeout(timeout.current);relay.current=null;}
    }
    return;
   }
  } catch (cause) {
   if (id !== session.current) return;
   setPhase('failed');
   setError(cause instanceof VoiceInputError ? cause.message : '无法读取这段录音，请重新录制。');
  }
 }

 async function start() {
  reset();
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || typeof OfflineAudioContext === 'undefined') {
   setError('此浏览器暂不支持录音，可以继续打字。');
   return;
  }
  const id = session.current;
  setEngine(official?'OpenAI':'私人服务器');setPhase('permission');
  let stream: MediaStream | undefined;
  try {
   stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true }, video: false });
   if (id !== session.current) { stream.getTracks().forEach(track => track.stop()); return; }
   const mimeType = recorderTypes.find(type => MediaRecorder.isTypeSupported?.(type));
   const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64000 });
   const current: Recording = { recorder, stream, chunks: [], bytes: 0, started: performance.now(),pausedMs:0 };
   recording.current = current;
   {
    const controller=new AbortController();relay.current=controller;
    const preview=(text:string)=>{if(id===session.current)setPartial(text)};
    current.live=official?startOfficial(scope,controller.signal,preview):startLive(privateProvider(scope),controller.signal,preview);
   }
   try{
    const levels:number[]=[];let voiced=0,quiet=0;
    current.capture=captureFrames(stream,frame=>{
     if(id!==session.current)return;
     let energy=0;for(const value of frame)energy+=value*value;
     levels.push(Math.min(1,Math.sqrt(energy/frame.length)*10));
     if(levels.length>32)levels.shift();
     const bars=wave.current?.children;
     if(bars)for(let i=0;i<bars.length;i++)(bars[i] as HTMLElement).style.height=(3+26*(levels[levels.length-bars.length+i]??0))+'px';
     current.live?.push(frame);
     if(auto&&recorder.state==='recording'){
      if(Math.sqrt(energy/frame.length)>.012){voiced+=frame.length;quiet=0}else quiet+=frame.length;
      if(voiced>=4800&&quiet>=22400)recorder.stop();
      else if(!voiced&&quiet>160000)reset();
     }
    });
   }catch{/* Browser without AudioWorklet: decode the retained recording on stop. */}
   recorder.ondataavailable = event => {
    if (id !== session.current || !event.data.size) return;
    current.bytes += event.data.size;
    if (current.bytes > byteLimit) {
     reset();
     setError('录音超过大小限制，请录短一点。');
     return;
    }
    current.chunks.push(event.data);
   };
   recorder.onerror = () => {
    if (id !== session.current) return;
    reset();
    setError('录音中断，请重试。');
   };
   recorder.onstop = async () => {
    if (id !== session.current) return;
    clearInterval(current.clock);
    const duration=((current.pausedAt??performance.now())-current.started-current.pausedMs)/1000;
    setPhase('transcribing');setPaused(false);
    const flushed=current.capture?.flush();
    releaseRecording(current);
    const audio = new Blob(current.chunks, { type: recorder.mimeType || current.chunks[0]?.type });
    if (!audio.size) { reset(); setError('这段录音为空，请重试。'); return; }
    const voice = { audio, seconds: Math.max(1, Math.min(secondsLimit, Math.round(duration))) };
    setClip(voice);
    const captured=await flushed;
    if(id!==session.current)return;
    if(current.live&&captured){
     try{
      const activeRelay=relay.current;
      const deadline=setTimeout(()=>activeRelay?.abort(),16000);
      const text=await current.live.finish(duration).finally(()=>clearTimeout(deadline));
      if(id!==session.current)return;
      relay.current?.abort();recording.current=null;
      onTextRef.current(text);setPhase('ready');return;
     }catch{/* Retry from the intact clip when a segment is unavailable. */}
    }
    if(id!==session.current)return;
    relay.current?.abort();recording.current=null;
    void transcribe(voice,id,official&&!(current.live&&'started' in current.live&&current.live.started));
   };
   current.started=performance.now();
   recorder.start(500);
   current.clock = setInterval(() => {
    const elapsed = Math.floor(((current.pausedAt??performance.now()) - current.started-current.pausedMs) / 1000);
    setSeconds(Math.min(secondsLimit, elapsed));
    if (elapsed >= secondsLimit && recorder.state !== 'inactive') recorder.stop();
   }, 200);
   setPhase('recording');
  } catch (cause) {
   stream?.getTracks().forEach(track => track.stop());
   if (id !== session.current) return;
   reset();
   setError(permissionMessage(cause));
  }
 }

 return {
  phase, engine, seconds, error, clip, start, reset, partial, paused,wave,
  togglePause(){
   const rec=recording.current;
   if(!rec||rec.recorder.state==='inactive')return;
   if(rec.pausedAt!==undefined){
    rec.pausedMs+=performance.now()-rec.pausedAt;rec.pausedAt=undefined;
    rec.capture?.pause(false);rec.recorder.resume();setPaused(false);
   }else{
    rec.pausedAt=performance.now();rec.capture?.pause(true);rec.recorder.pause();setPaused(true);
   }
  },
  active: ['permission', 'recording', 'loading', 'transcribing'].includes(phase),
  stop() { if (recording.current&&recording.current.recorder.state!=='inactive') recording.current.recorder.stop(); },
  retry() { if (clip && phase === 'failed') {setPartial('');void transcribe(clip)} },
 };
}
