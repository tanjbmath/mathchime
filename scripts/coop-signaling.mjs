// Pairing only. Gameplay remains peer-to-peer and never reaches this service.
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isIP } from 'node:net';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const TOKEN = /^[a-f0-9]{48}$/;
const ROOT = '/v1/rooms';
export const ROOM_TTL_MS = 300_000;
const CLAIM_MS = 50_000;
const BODY_MAX = 28_000;
const MAX_ROOMS = 300;
const LIMIT_WINDOW = 60_000;
const MAX_IPS = 5000;

const error = (status, message) => ({status, body:{error:message}});
const ok = (body) => ({status:200, body});

function isSignal(value, type) {
  if (typeof value !== 'string' || value.length > 24_000 || !/^TIDE1\.[A-Za-z0-9+/=]+$/.test(value)) return false;
  try {
    const x = JSON.parse(Buffer.from(value.slice(6), 'base64').toString('utf8'));
    return x?.v === 1 && x.type === type && typeof x.sdp === 'string' && x.sdp.length <= 16_000 &&
      x.sdp.startsWith('v=0') && /^m=application /m.test(x.sdp) && !/^m=(audio|video) /m.test(x.sdp);
  } catch { return false; }
}
function byToken(token, expected) {
  return typeof token === 'string' && TOKEN.test(token) && typeof expected === 'string' && TOKEN.test(expected) &&
    timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(expected, 'hex'));
}
const randomToken = () => randomBytes(24).toString('hex');

export function createRoomRegistry({clock = Date.now} = {}) {
  const rooms = new Map(), limits = new Map();
  function sweep(now = clock()) {
    for (const [key, room] of rooms) if (room.expiresAt <= now) rooms.delete(key);
    for (const [key, rate] of limits) if (rate.until <= now) limits.delete(key);
  }
  function limited(ip, kind, max, now) {
    const key = ip + ':' + kind;
    const previous = limits.get(key);
    if (!previous || previous.until <= now) {
      if (!previous && limits.size >= MAX_IPS) return true;
      limits.set(key, {count: 1, until: now + LIMIT_WINDOW});
      return false;
    }
    previous.count++;
    return previous.count > max;
  }
  function apply(route, x, ip = 'local') {
    const now = clock();
    if (!x || typeof x !== 'object' || Array.isArray(x)) return error(400,'Invalid pairing request.');
    if (limited(ip, 'all', 180, now)) return error(429,'Too many requests. Try again in a minute.');
    if (route === 'create') {
      if (limited(ip, route, 15, now)) return error(429,'Too many rooms. Try again in a minute.');
      if (!isSignal(x.offer,'offer')) return error(400,'Invalid room invitation.');
      if (rooms.size >= MAX_ROOMS) sweep(now);
      if (rooms.size >= MAX_ROOMS) return error(503,'Room service is full. Try again shortly.');
      let code;
      do {
        code = Array.from(randomBytes(6), b => ALPHABET[b & 31]).join('');
      } while (rooms.has(code));
      const token = randomToken();
      const expiresAt = now + ROOM_TTL_MS;
      rooms.set(code, {host: token, guest: '', claimUntil: 0, offer:x.offer, answer:null, expiresAt});
      return ok({code, token, expiresAt});
    }
    if (route === 'join' && limited(ip, route, 30, now)) return error(429,'Too many attempts. Try again in a minute.');
    const code = typeof x.code === 'string' ? x.code.toUpperCase().trim() : '';
    if (!CODE.test(code)) return error(400,'Enter a six-character room code.');
    const room = rooms.get(code);
    if (!room || room.expiresAt <= now) {
      if (room) rooms.delete(code);
      return error(404,'This room is unavailable. Check the code or ask for a new one.');
    }
    if (route === 'join') {
      if (room.answer || room.claimUntil > now) return error(409,'This room already has a guest.');
      room.guest = randomToken();
      room.claimUntil = now + CLAIM_MS;
      return ok({offer:room.offer, token:room.guest});
    }
    if (route === 'answer') {
      if (!byToken(x.token, room.guest)) return error(403,'This seat is no longer yours.');
      if (!isSignal(x.answer,'answer')) return error(400,'Invalid connection reply.');
      if (room.answer) return room.answer === x.answer ? ok({ok:true}) : error(409,'A reply was already sent.');
      if (room.claimUntil <= now) return error(409,'Your place expired. Rejoin the room.');
      room.answer = x.answer;
      return ok({ok:true});
    }
    if (route === 'status' && byToken(x.token,room.host)) return ok({answer:room.answer});
    if (route === 'close') {
      if (byToken(x.token,room.host)) {rooms.delete(code);return ok({ok:true});}
      if (!room.answer && byToken(x.token,room.guest)) {
        room.guest = '';room.claimUntil = 0;return ok({ok:true});
      }
    }
    return error(403,'You do not have access to this room.');
  }
  return {apply,sweep};
}

const ROUTES = new Map([[ROOT,'create'], ...['join','answer','status','close'].map(n=>[ROOT+'/'+n,n])]);
class BodyError extends Error {
  constructor(status,message) {super(message);this.status=status;}
}
function readJson(req) {
  return new Promise((resolve,reject) => {
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
      req.resume();reject(new BodyError(415,'Use JSON for pairing.'));return;
    }
    let size=0;const parts=[];
    req.on('data', part => {
      size += part.length;
      if (size > BODY_MAX) {parts.length=0;reject(new BodyError(413,'Pairing message is too large.'));}
      else parts.push(part);
    });
    req.on('end', () => {
      if (size > BODY_MAX) return;
      try {resolve(JSON.parse(Buffer.concat(parts).toString('utf8')));}
      catch {reject(new BodyError(400,'Invalid pairing request.'));}
    });
    req.on('aborted', () => reject(new BodyError(400,'Pairing request interrupted.')));
    req.on('error', () => reject(new BodyError(400,'Pairing request interrupted.')));
  });
}
function write(res, status, body) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(body));
}

export function makeSignalingServer({origins, registry = createRoomRegistry(), serveGame = false, trustedProxy = false}) {
  const html = fileURLToPath(new URL('../dist/index.html',import.meta.url));
  const app = createServer(async (req,res) => {
    const pathname = (req.url ?? '').split('?')[0];
    const route = ROUTES.get(pathname);
    const origin = req.headers.origin;
    const originAllowed = typeof origin === 'string' && origins.includes(origin);
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    if (!route) {
      // A local companion runner for preview (never serves source or arbitrary files).
      if (serveGame && req.method === 'GET' && ['/', '/index.html','/tide-chime.html'].includes(pathname)) {
        try {statSync(html);} catch {return write(res,503,{error:'Build Tide Chime first.'});}
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        const stream=createReadStream(html);
        stream.on('error',()=>res.destroy());
        stream.pipe(res);return;
      }
      return write(res,404,{error:'Not found.'});
    }
    res.setHeader('Vary','Origin');
    if (origin && !originAllowed) return write(res,403,{error:'This game origin is not permitted.'});
    if (originAllowed) res.setHeader('Access-Control-Allow-Origin',origin);
    if (req.method === 'OPTIONS') {
      if (!originAllowed) return write(res,403,{error:'This game origin is not permitted.'});
      res.writeHead(204,{'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Max-Age':'600'});
      res.end();return;
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow','POST, OPTIONS');return write(res,405,{error:'Method not allowed.'});
    }
    // Enable only behind a trusted proxy that overwrites/appends the real client IP.
    const forwarded = typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',').at(-1)?.trim() : undefined;
    const ip=trustedProxy && forwarded && isIP(forwarded) ? forwarded : req.socket.remoteAddress ?? 'local';
    try {
      const input = await readJson(req);
      const result = registry.apply(route,input,ip);
      write(res,result.status,result.body);
    } catch (e) {
      if (!res.destroyed) write(res,e instanceof BodyError ? e.status : 500,{error:e instanceof BodyError ? e.message : 'Room service unavailable.'});
    }
  });
  app.keepAliveTimeout=5000;
  app.requestTimeout=12_000;
  app.headersTimeout=8000;
  const upkeep=setInterval(()=>registry.sweep(),30_000);
  upkeep.unref();
  app.on('close',()=>clearInterval(upkeep));
  return app;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port=Number(process.env.PORT || 8787);
  const host=process.env.TIDE_SIGNAL_HOST || '127.0.0.1';
  const origins=(process.env.TIDE_SIGNAL_ORIGINS || `http://127.0.0.1:${port},http://localhost:${port}`).split(',').map(v=>v.trim()).filter(Boolean);
  const server=makeSignalingServer({origins,serveGame:process.env.TIDE_SERVE_GAME==='1',trustedProxy:process.env.TIDE_TRUST_PROXY==='1'});
  server.listen(port,host,()=>console.log(`Tide Chime pairing listening on ${host}:${port}`));
}
