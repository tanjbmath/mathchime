import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCoopMove, createCoopMatch, validSetup, PROTOCOL, readRoomMessage, whoseTurn, type CoopMatch, type CoopSetup} from './coopCross';
import {decodeSignal,encodeSignal} from './coopPeer';

const cfg: CoopSetup = {seed:239106,size:19,operation:'add',mathLevel:'beginner'};
const accepted = (x: CoopMatch | string) => { assert.notEqual(typeof x,'string'); return x as CoopMatch; };

test('two peers generate the same hive and exchange turns through completion', () => {
  let host = createCoopMatch(cfg);
  let guest = createCoopMatch(cfg);
  assert.deepEqual(host,guest);
  const first = host.board.validLines[0].indices;
  assert.equal(typeof applyCoopMove(host,'guest',{turn:0,path:first}),'string');
  assert.equal(typeof applyCoopMove(host,'host',{turn:0,path:[0,0,0]}),'string');
  assert.equal(typeof applyCoopMove(host,'host',{turn:0,path:[100,200,300]}),'string');
  host = accepted(applyCoopMove(host,'host',{turn:0,path:first}));
  guest = accepted(applyCoopMove(guest,'host',{turn:0,path:first}));
  assert.deepEqual(host,guest);
  assert.equal(host.lit,3);
  assert.equal(typeof applyCoopMove(host,'guest',{turn:1,path:first}),'string');
  assert.equal(typeof applyCoopMove(host,'guest',{turn:0,path:null}),'string');
  const pass = {turn:1,path:null};
  host = accepted(applyCoopMove(host,'guest',pass));
  guest = accepted(applyCoopMove(guest,'guest',pass));
  assert.equal(host.lit,3);
  for (const line of host.board.validLines) {
    if (host.won) break;
    if (host.lines.some(l=>l.undirectedKey===line.undirectedKey)) continue;
    const who = whoseTurn(host.turn), move = {turn:host.turn,path:line.indices};
    host = accepted(applyCoopMove(host,who,move));
    guest = accepted(applyCoopMove(guest,who,move));
  }
  assert.deepEqual(host,guest);
  assert.equal(host.won,true);
  assert.equal(host.lit,19);
  assert.equal(typeof applyCoopMove(host,whoseTurn(host.turn),{turn:host.turn,path:null}),'string');
});

test('room messages reject unknown protocol, oversized input and malformed turns', () => {
  assert.equal(validSetup({...cfg,size:100000}),false);
  assert.equal(validSetup({...cfg,seed:-1}),false);
  const valid = {v:PROTOCOL,kind:'start',setup:cfg};
  assert.deepEqual(readRoomMessage(JSON.stringify(valid)),valid);
  assert.equal(readRoomMessage(JSON.stringify({...valid,v:999})),null);
  assert.equal(readRoomMessage('x'.repeat(2500)),null);
  for (const path of [[1,2,3,4],[1,2,null],[1,-1,2],1]) {
    assert.equal(readRoomMessage(JSON.stringify({v:PROTOCOL,kind:'try',move:{turn:0,path}})),null);
  }
});

test('manual codes are versioned and reject the wrong type and media offers', () => {
  const offer = {type:'offer',sdp:'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'} as const;
  const code = encodeSignal(offer);
  assert.deepEqual(decodeSignal(' '+code+'\n','offer'),offer);
  assert.throws(()=>decodeSignal(code,'answer'),/reply code/);
  assert.throws(()=>decodeSignal(code+'x'.repeat(24000),'offer'),/invite code/);
  assert.throws(()=>decodeSignal(encodeSignal({...offer,sdp:offer.sdp+'m=video 9 UDP/TLS/RTP/SAVPF 96\r\n'}),'offer'),/invite code/);
});
