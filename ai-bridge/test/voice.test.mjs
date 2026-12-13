import test from 'node:test';
import assert from 'node:assert/strict';
import {voiceServer} from '../src/voice.mjs';
import {voiceRequest} from '../../site/lib/live-voice-request.mjs';
test('private voice checks signature, WAV framing and replay',async t=>{
 const secret='a'.repeat(43);
 const server=voiceServer(secret,undefined,async(url,{body})=>{
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal((await body.get('file').slice(0,4).text()),'RIFF');
  return Response.json({text:'example'});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 const req=await voiceRequest({origin,secret},Buffer.alloc(16000).toString('base64'));
 const bad=req.clone();bad.headers.delete('X-Task-Signature');
 assert.equal((await fetch(bad)).status,403);
 assert.equal((await (await fetch(req.clone())).json()).text,'example');
 assert.equal((await fetch(req)).status,400);
});
