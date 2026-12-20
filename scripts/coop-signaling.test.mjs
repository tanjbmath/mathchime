import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createRoomRegistry, makeSignalingServer, ROOM_TTL_MS } from './coop-signaling.mjs';

const signal = (type, media = 'application') => 'TIDE1.'+Buffer.from(JSON.stringify({
  v:1,type,sdp:`v=0\r\nm=${media} 9 UDP/DTLS/SCTP webrtc-datachannel\r\n`,
})).toString('base64');
const offer=signal('offer'), answer=signal('answer');

test('six-character rooms exchange only setup data and require the correct seat token', () => {
  const r=createRoomRegistry();
  const created=r.apply('create',{offer});
  assert.equal(created.status,200);
  const {code,token}=created.body;
  assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/);
  assert.match(token,/^[a-f0-9]{48}$/);
  assert.equal(r.apply('status',{code,token}).body.answer,null);
  assert.equal(r.apply('answer',{code,token,answer}).status,403);
  const joined=r.apply('join',{code:code.toLowerCase()}).body;
  assert.equal(joined.offer,offer);
  assert.notEqual(joined.token,token);
  assert.equal(r.apply('join',{code}).status,409);
  assert.equal(r.apply('close',{code,token:'a'.repeat(48)}).status,403);
  assert.equal(r.apply('status',{code,token:joined.token}).status,403);
  assert.equal(r.apply('answer',{code,token:joined.token,answer:'wrong'}).status,400);
  assert.equal(r.apply('answer',{code,token:joined.token,answer}).status,200);
  assert.equal(r.apply('answer',{code,token:joined.token,answer}).status,200);
  assert.equal(r.apply('status',{code,token}).body.answer,answer);
  assert.equal(r.apply('join',{code}).status,409);
  assert.equal(r.apply('close',{code,token}).status,200);
  assert.equal(r.apply('join',{code}).status,404);
});

test('guest claims expire and release, rooms expire, and attempts are limited', () => {
  let t=100_000;const r=createRoomRegistry({clock:()=>t});
  const {code,token}=r.apply('create',{offer}).body;
  const guest=r.apply('join',{code}).body.token;
  t+=51_000;
  assert.equal(r.apply('answer',{code,token:guest,answer}).status,409);
  const next=r.apply('join',{code}).body.token;
  assert.notEqual(next,guest);
  assert.equal(r.apply('close',{code,token:next}).status,200);
  assert.equal(r.apply('join',{code}).status,200);
  t+=ROOM_TTL_MS;r.sweep();
  assert.equal(r.apply('status',{code,token}).status,404);
  assert.equal(r.apply('create',{offer:signal('offer','video')}).status,400);
  for(let i=0;i<30;i++) assert.equal(r.apply('join',{code:'AAAAAA'},'one-client').status,404);
  assert.equal(r.apply('join',{code:'AAAAAA'},'one-client').status,429);
  assert.equal(r.apply('join',{code:'AAAAAA'},'other-client').status,404);
});

test('HTTP API permits configured browser origins, caps messages, and rejects host-token theft',async t=>{
  const origin='https://tanjbmath.github.io';
  const server=makeSignalingServer({origins:[origin]});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const root='http://127.0.0.1:'+server.address().port+'/v1/rooms';
  const post=(suffix,body,want=origin) => fetch(root+suffix,{
    method:'POST',headers:{origin:want,'content-type':'application/json'},body:JSON.stringify(body),
  });
  const preflight=await fetch(root,{method:'OPTIONS',headers:{origin}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
  assert.equal((await post('',{offer},'https://elsewhere.invalid')).status,403);
  assert.equal((await post('',{offer:'x'.repeat(29000)})).status,413);
  const res=await post('',{offer});
  assert.equal(res.status,200);
  assert.equal(res.headers.get('cache-control'),'no-store');
  const {code,token}=await res.json();
  const guest=await (await post('/join',{code})).json();
  assert.notEqual(guest.token,token);
  assert.equal((await post('/status',{code,token:guest.token})).status,403);
  assert.equal((await post('/answer',{code,token:guest.token,answer})).status,200);
  assert.equal((await (await post('/status',{code,token})).json()).answer,answer);
});
