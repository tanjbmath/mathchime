import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cleanRoomCode, iceConfig, shortRoomId} from './coopOnline';

test('short codes use a separate namespace and drop ambiguous characters', () => {
  assert.equal(cleanRoomCode(' a2- b3c4\n0IO1 '),'A2B3C4');
  assert.equal(shortRoomId('A2B3C4'),'tide-chime-cross-v1-A2B3C4');
});
test('no relay URL means no credential request and STUN only', async () => {
  const config = await iceConfig('', new AbortController().signal, async () => {throw Error('unexpected fetch');});
  assert.deepEqual(config.iceServers,[{urls:'stun:stun.l.google.com:19302'}]);
});
test('relay configuration accepts TURN only and fetches without cookies or cache', async () => {
  Object.defineProperty(globalThis,'location',{value:{href:'https://tanjbmath.github.io/mathchime/'}, configurable:true});
  const config = await iceConfig('https://relay.example/ice', new AbortController().signal, async (url,opts) => {
    assert.equal(String(url),'https://relay.example/ice');
    assert.equal(opts?.credentials,'omit');
    assert.equal(opts?.cache,'no-store');
    return Response.json({iceServers:[{urls:['stun:other.example','turns:relay.example:443?transport=tcp'],username:'temp',credential:'test'}]});
  });
  assert.deepEqual(config.iceServers?.at(-1),{urls:['turns:relay.example:443?transport=tcp'],username:'temp',credential:'test'});
});
test('relay endpoint refuses insecure transport and malformed response', async () => {
  const signal = new AbortController().signal;
  await assert.rejects(iceConfig('http://relay.example/',signal),/misconfigured/);
  await assert.rejects(iceConfig('https://relay.example/',signal,async()=>Response.json({iceServers:[{urls:'turn:relay.example:443'}]})),/no usable routes/);
});

test('Metered online mode reads the welcome TURN list and closes without transmitting', async () => {
  const {meteredIce} = await import('./coopOnline');
  let route = '';
  let closed = false;
  class Fake extends EventTarget {
    constructor(url: URL) {
      super();
      route = url.origin + url.pathname;
      queueMicrotask(() => this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({
        type:'welcome',metadata:{iceServers:[{urls:['turns:relay.example:443'],username:'temp',credential:'test'}]},
      })})));
    }
    close() { closed = true; }
  }
  const out = await meteredIce('pk_live_unittestpublickey',new AbortController().signal,Fake as unknown as typeof WebSocket);
  assert.equal(route,'wss://rms.metered.ca/v1');
  assert.equal(out.length,1);
  assert.equal(closed,true);
  await assert.rejects(meteredIce('sk_secret_not_browser_safe',new AbortController().signal,Fake as unknown as typeof WebSocket));
});

test('a Metered outage does not prevent direct short-code pairing', async () => {
  const {onlineIce} = await import('./coopOnline');
  const result = await onlineIce('', 'pk_live_unittestpublickey', new AbortController().signal,
    async () => { throw new Error('quota or network failure'); });
  assert.deepEqual(result.iceServers,[{urls:'stun:stun.l.google.com:19302'}]);
});
